create or replace function public.meesho_sales_period(p_from date,p_to date,p_basis text)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare out_rows jsonb; out_metrics jsonb;
begin
  if p_basis not in ('order','delivery','payment') or p_to<p_from then raise exception 'Invalid period or date basis'; end if;
  if p_basis='delivery' then return jsonb_build_object('available',false,'reason','The supplied Meesho reports do not include a verified delivery date.'); end if;
  if p_basis='order' then
    select coalesce(jsonb_agg(jsonb_build_object('reference',r.order_reference,'status',r.safe_data->>'status','date',r.safe_data->>'orderDate','sku',r.safe_data->>'sku','quantity',r.safe_data->>'quantity','amount',r.safe_data->>'discountedAmount','paymentMatched',exists(select 1 from public.meesho_import_rows p where p.workspace_id=r.workspace_id and p.import_kind='payments' and p.order_reference=r.order_reference),'rowNumber',r.row_number) order by r.row_number),'[]'::jsonb)
      into out_rows from public.meesho_import_rows r where r.import_kind='orders' and (r.safe_data->>'orderDate')::date between p_from and p_to;
    select jsonb_build_object('orders',count(*),'cancelled',count(*) filter(where upper(safe_data->>'status') like '%CANCEL%'),'delivered',count(*) filter(where upper(safe_data->>'status') like '%DELIVER%'),'units',coalesce(sum((safe_data->>'quantity')::numeric) filter(where upper(safe_data->>'status') not like '%CANCEL%'),0),'soldValue',coalesce(sum((safe_data->>'discountedAmount')::numeric) filter(where upper(safe_data->>'status') not like '%CANCEL%'),0)) into out_metrics
      from public.meesho_import_rows where import_kind='orders' and (safe_data->>'orderDate')::date between p_from and p_to;
  else
    select coalesce(jsonb_agg(jsonb_build_object('reference',r.order_reference,'status',r.safe_data->>'status','date',r.safe_data->>'paymentDate','transaction',r.safe_data->>'transactionReference','estimatedSettlement',r.safe_data->>'estimatedSettlement','returnFee',r.safe_data->>'returnShippingFee','saleAmount',r.safe_data->>'saleAmount','returnAmount',r.safe_data->>'returnAmount','orderMatched',exists(select 1 from public.meesho_import_rows o where o.workspace_id=r.workspace_id and o.import_kind='orders' and o.order_reference=r.order_reference),'rowNumber',r.row_number) order by r.row_number),'[]'::jsonb)
      into out_rows from public.meesho_import_rows r where r.import_kind='payments' and (r.safe_data->>'paymentDate')::date between p_from and p_to;
    select jsonb_build_object('paymentRows',count(*),'estimatedSettlement',coalesce(sum((safe_data->>'estimatedSettlement')::numeric),0),'returnFees',coalesce(sum(abs((safe_data->>'returnShippingFee')::numeric)),0),'customerReturns',count(*) filter(where lower(safe_data->>'status')='return'),'rto',count(*) filter(where lower(safe_data->>'status')='rto'),'unmatched',count(*) filter(where not exists(select 1 from public.meesho_import_rows o where o.workspace_id=meesho_import_rows.workspace_id and o.import_kind='orders' and o.order_reference=meesho_import_rows.order_reference))) into out_metrics
      from public.meesho_import_rows where import_kind='payments' and (safe_data->>'paymentDate')::date between p_from and p_to;
  end if;
  return jsonb_build_object('available',true,'basis',p_basis,'from',p_from,'to',p_to,'metrics',out_metrics,'rows',out_rows);
end $$;
revoke all on function public.meesho_sales_period(date,date,text) from public,anon;
grant execute on function public.meesho_sales_period(date,date,text) to authenticated;
