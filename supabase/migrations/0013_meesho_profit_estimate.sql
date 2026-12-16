create or replace function public.meesho_profit_period(p_from date,p_to date,p_basis text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare result jsonb;
begin
  if p_basis not in ('order','payout') or p_to<p_from then raise exception 'Invalid period or profit date basis'; end if;
  with latest_orders as (
    select distinct on (r.workspace_id,r.order_reference) r.workspace_id,r.order_reference,r.safe_data,r.row_number
    from public.meesho_import_rows r join public.meesho_import_batches b on b.id=r.batch_id and b.workspace_id=r.workspace_id
    where r.import_kind='orders' order by r.workspace_id,r.order_reference,b.created_at desc,r.row_number desc
  ), payments as (
    select p.workspace_id,p.order_reference,
      sum((p.safe_data->>'estimatedSettlement')::numeric) as estimated_settlement,
      sum(abs(coalesce((p.safe_data->>'returnShippingFee')::numeric,0))) as return_fee,
      min(nullif(p.safe_data->>'paymentDate','')::date) as payout_date,
      count(*) as payment_rows,
      bool_or(coalesce((p.safe_data->>'isFinal')::boolean,false)) as has_final
    from public.meesho_import_rows p
    where p.import_kind='payments' and (p_basis='order' or (p.safe_data->>'paymentDate')::date between p_from and p_to)
    group by p.workspace_id,p.order_reference
  ), inspections as (
    select i.workspace_id,i.order_reference,sum(i.resellable_qty) as resellable_qty,
      sum(i.damaged_qty+i.other_unsellable_qty) as damaged_qty
    from public.meesho_return_inspections i group by i.workspace_id,i.order_reference
  ), order_costs as (
    select o.workspace_id,o.order_reference,o.safe_data,
      case when upper(coalesce(o.safe_data->>'status','')) like '%CANCEL%' then true else false end as cancelled,
      coalesce((o.safe_data->>'quantity')::numeric,0) as qty,
      nullif(o.safe_data->>'orderDate','')::date as order_date,
      prod.id as product_id,coalesce(prod.sku,o.safe_data->>'sku') as sku,
      coalesce((select sum(pl.qty*pl.unit_cost)/nullif(sum(pl.qty),0) from public.purchase_lines pl join public.purchases pu on pu.id=pl.purchase_id and pu.workspace_id=pl.workspace_id where pl.workspace_id=o.workspace_id and pl.product_id=prod.id and pu.purchase_date<=nullif(o.safe_data->>'orderDate','')::date),prod.purchase_price) as unit_cost,
      (select coalesce(sum(i.resellable_qty),0) from public.meesho_return_inspections i where i.workspace_id=o.workspace_id and i.order_reference=o.order_reference) as resellable_returns,
      (select coalesce(sum(i.damaged_qty+i.other_unsellable_qty),0) from public.meesho_return_inspections i where i.workspace_id=o.workspace_id and i.order_reference=o.order_reference) as damaged_returns
    from latest_orders o
    left join lateral (
      select candidate.* from public.products candidate
      where candidate.workspace_id=o.workspace_id and (
        lower(trim(candidate.sku))=lower(trim(o.safe_data->>'sku')) or exists(
          select 1 from public.platform_listings l where l.workspace_id=candidate.workspace_id and l.product_id=candidate.id and l.platform='meesho' and lower(trim(l.platform_sku))=lower(trim(o.safe_data->>'sku'))
        )
      ) order by (lower(trim(candidate.sku))=lower(trim(o.safe_data->>'sku'))) desc limit 1
    ) prod on true
    where (p_basis='payout' or nullif(o.safe_data->>'orderDate','')::date between p_from and p_to)
  ), line_rows as (
    select c.*,p.estimated_settlement,p.return_fee,coalesce(p.payment_rows,0) as payment_rows,coalesce(i.resellable_qty,0) as resellable_qty,coalesce(i.damaged_qty,0) as damaged_qty,
      greatest(c.qty-coalesce(i.resellable_qty,0)-coalesce(i.damaged_qty,0),0)*coalesce(c.unit_cost,0) as cogs,
      coalesce(i.damaged_qty,0)*coalesce(c.unit_cost,0) as damaged_cost,
      case when c.cancelled then 0 when p.estimated_settlement is null or c.unit_cost is null then null else p.estimated_settlement-greatest(c.qty-coalesce(i.resellable_qty,0)-coalesce(i.damaged_qty,0),0)*c.unit_cost-coalesce(i.damaged_qty,0)*c.unit_cost end as estimated_profit,
      exists(select 1 from public.purchases pu join public.purchase_lines pl on pl.purchase_id=pu.id and pl.workspace_id=pu.workspace_id where pu.workspace_id=c.workspace_id and pl.product_id=c.product_id and pu.purchase_date<=c.order_date) as has_purchase_cost,
      p.payout_date
    from order_costs c left join payments p on p.workspace_id=c.workspace_id and p.order_reference=c.order_reference left join inspections i on i.workspace_id=c.workspace_id and i.order_reference=c.order_reference
  ), selected as (
    select * from line_rows where not cancelled and (p_basis='order' or exists(select 1 from public.meesho_import_rows pm where pm.import_kind='payments' and pm.order_reference=line_rows.order_reference and (pm.safe_data->>'paymentDate')::date between p_from and p_to))
  )
  select jsonb_build_object(
    'basis',p_basis,'from',p_from,'to',p_to,
    'metrics',jsonb_build_object(
      'orders',count(*),'estimatedProfit',coalesce(sum(estimated_profit),0),
      'estimatedRows',count(*) filter(where estimated_profit is not null),
      'missingSettlement',count(*) filter(where estimated_settlement is null),
      'missingCost',count(*) filter(where unit_cost is null),
      'fallbackCost',count(*) filter(where unit_cost is not null and not coalesce(has_purchase_cost,false)),
      'cogs',coalesce(sum(cogs),0),'damagedCost',coalesce(sum(damaged_cost),0),
      'estimatedSettlement',coalesce(sum(estimated_settlement),0),'returnFeesAlreadyDeducted',coalesce(sum(return_fee),0)
    ),
    'rows',coalesce(jsonb_agg(jsonb_build_object('reference',order_reference,'date',case when p_basis='payout' then payout_date else order_date end,'sku',sku,'quantity',qty,'estimatedSettlement',estimated_settlement,'paymentRows',payment_rows,'unitCost',unit_cost,'cogs',cogs,'resellableReturns',resellable_qty,'damagedUnits',damaged_qty,'damagedCost',damaged_cost,'returnFeesAlreadyDeducted',return_fee,'estimatedProfit',estimated_profit,'costSource',case when unit_cost is null then 'missing' when coalesce(has_purchase_cost,false) then 'purchases' else 'product-master fallback' end) order by case when p_basis='payout' then payout_date else order_date end,order_reference),'[]'::jsonb)
  ) into result from selected;
  return result;
end $$;
revoke all on function public.meesho_profit_period(date,date,text) from public,anon;
grant execute on function public.meesho_profit_period(date,date,text) to authenticated;
