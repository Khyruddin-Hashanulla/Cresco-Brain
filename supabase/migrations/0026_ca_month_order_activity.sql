create or replace function public.ca_month_snapshot(p_workspace_id uuid,p_month_start date)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  select jsonb_build_object(
    'month',p_month_start,
    'sales',coalesce((select jsonb_agg(jsonb_build_object('document',to_jsonb(sd)-'notes','lines',coalesce((select jsonb_agg(to_jsonb(sl)) from public.sale_lines sl where sl.workspace_id=sd.workspace_id and sl.sale_document_id=sd.id),'[]'::jsonb),'charges',coalesce((select jsonb_agg(to_jsonb(sc)) from public.sale_charges sc where sc.workspace_id=sd.workspace_id and sc.sale_document_id=sd.id),'[]'::jsonb)) order by sd.document_date,sd.document_number) from public.sale_documents sd where sd.workspace_id=p_workspace_id and sd.document_date>=p_month_start and sd.document_date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'purchases',coalesce((select jsonb_agg(jsonb_build_object('purchase',to_jsonb(pu)-'notes','lines',coalesce((select jsonb_agg(to_jsonb(pl)) from public.purchase_lines pl where pl.workspace_id=pu.workspace_id and pl.purchase_id=pu.id),'[]'::jsonb)) order by pu.purchase_date,pu.invoice_no) from public.purchases pu where pu.workspace_id=p_workspace_id and pu.purchase_date>=p_month_start and pu.purchase_date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'expenses',coalesce((select jsonb_agg(to_jsonb(e) order by e.expense_date,e.id) from public.expenses e where e.workspace_id=p_workspace_id and e.expense_date>=p_month_start and e.expense_date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'meesho_orders',coalesce((select jsonb_agg(jsonb_build_object('reference',r.order_reference,'row_number',r.row_number,'data',r.safe_data,'flags',r.flags) order by r.order_reference,r.row_number) from public.meesho_import_rows r where r.workspace_id=p_workspace_id and r.import_kind='orders' and nullif(r.safe_data->>'orderDate','')::date>=p_month_start and nullif(r.safe_data->>'orderDate','')::date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'meesho_payments',coalesce((select jsonb_agg(jsonb_build_object('reference',r.order_reference,'row_number',r.row_number,'data',r.safe_data,'flags',r.flags) order by r.order_reference,r.row_number) from public.meesho_import_rows r where r.workspace_id=p_workspace_id and r.import_kind='payments' and nullif(r.safe_data->>'paymentDate','')::date>=p_month_start and nullif(r.safe_data->>'paymentDate','')::date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'returns',coalesce((select jsonb_agg(to_jsonb(i) order by i.received_date,i.order_reference) from public.meesho_return_inspections i where i.workspace_id=p_workspace_id and i.received_date>=p_month_start and i.received_date<(p_month_start+interval '1 month')::date),'[]'::jsonb)
  ) || jsonb_build_object(
    'orders',coalesce((select jsonb_agg(to_jsonb(o) order by o.order_date,o.id) from public.orders o
      where o.workspace_id=p_workspace_id and o.order_date>=p_month_start and o.order_date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'order_events',coalesce((select jsonb_agg(to_jsonb(e) order by e.event_date,e.id) from public.order_events e
      where e.workspace_id=p_workspace_id and e.event_date>=p_month_start and e.event_date<(p_month_start+interval '1 month')::date),'[]'::jsonb),
    'payout_checks',coalesce((select jsonb_agg(to_jsonb(c) order by c.period_end,c.id) from public.payout_checks c
      where c.workspace_id=p_workspace_id and c.period_end>=p_month_start and c.period_end<(p_month_start+interval '1 month')::date),'[]'::jsonb)
  );
$$;

create or replace function public.guard_ca_month_mutation()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare w uuid; d date; rid uuid;
begin
  if tg_op<>'INSERT' then
    if tg_table_name='orders' then
      foreach d in array array[old.order_date,old.shipped_date,old.delivered_date,old.paid_date,old.return_received_date,old.refund_date] loop
        perform public.assert_ca_month_unlocked(old.workspace_id,d);
      end loop;
    elsif tg_table_name='order_events' then
      perform public.assert_ca_month_unlocked(old.workspace_id,old.event_date);
    elsif tg_table_name='payout_checks' then
      for d in select generate_series(date_trunc('month',old.period_start)::date,date_trunc('month',old.period_end)::date,interval '1 month')::date loop
        perform public.assert_ca_month_unlocked(old.workspace_id,d);
      end loop;
    elsif tg_table_name='sale_documents' then perform public.assert_ca_month_unlocked(old.workspace_id,old.document_date);
    elsif tg_table_name='expenses' then perform public.assert_ca_month_unlocked(old.workspace_id,old.expense_date);
    elsif tg_table_name='purchases' then perform public.assert_ca_month_unlocked(old.workspace_id,old.purchase_date);
    elsif tg_table_name='purchase_lines' then select workspace_id,purchase_date into w,d from public.purchases where id=old.purchase_id; perform public.assert_ca_month_unlocked(w,d);
    elsif tg_table_name in ('sale_lines','sale_charges') then rid:=old.sale_document_id; select workspace_id,document_date into w,d from public.sale_documents where id=rid; perform public.assert_ca_month_unlocked(w,d);
    elsif tg_table_name='inventory_adjustments' then perform public.assert_ca_month_unlocked(old.workspace_id,old.effective_date);
    elsif tg_table_name='meesho_return_inspections' then perform public.assert_ca_month_unlocked(old.workspace_id,old.received_date);
    elsif tg_table_name='meesho_import_rows' then perform public.assert_ca_month_unlocked(old.workspace_id,nullif(old.safe_data->>'orderDate','')::date); perform public.assert_ca_month_unlocked(old.workspace_id,nullif(old.safe_data->>'paymentDate','')::date);
    end if;
  end if;
  if tg_op<>'DELETE' then
    if tg_table_name='orders' then
      foreach d in array array[new.order_date,new.shipped_date,new.delivered_date,new.paid_date,new.return_received_date,new.refund_date] loop
        perform public.assert_ca_month_unlocked(new.workspace_id,d);
      end loop;
    elsif tg_table_name='order_events' then
      perform public.assert_ca_month_unlocked(new.workspace_id,new.event_date);
    elsif tg_table_name='payout_checks' then
      for d in select generate_series(date_trunc('month',new.period_start)::date,date_trunc('month',new.period_end)::date,interval '1 month')::date loop
        perform public.assert_ca_month_unlocked(new.workspace_id,d);
      end loop;
    elsif tg_table_name='sale_documents' then perform public.assert_ca_month_unlocked(new.workspace_id,new.document_date);
    elsif tg_table_name='expenses' then perform public.assert_ca_month_unlocked(new.workspace_id,new.expense_date);
    elsif tg_table_name='purchases' then perform public.assert_ca_month_unlocked(new.workspace_id,new.purchase_date);
    elsif tg_table_name='purchase_lines' then select workspace_id,purchase_date into w,d from public.purchases where id=new.purchase_id; perform public.assert_ca_month_unlocked(w,d);
    elsif tg_table_name in ('sale_lines','sale_charges') then rid:=new.sale_document_id; select workspace_id,document_date into w,d from public.sale_documents where id=rid; perform public.assert_ca_month_unlocked(w,d);
    elsif tg_table_name='inventory_adjustments' then perform public.assert_ca_month_unlocked(new.workspace_id,new.effective_date);
    elsif tg_table_name='meesho_return_inspections' then perform public.assert_ca_month_unlocked(new.workspace_id,new.received_date);
    elsif tg_table_name='meesho_import_rows' then perform public.assert_ca_month_unlocked(new.workspace_id,nullif(new.safe_data->>'orderDate','')::date); perform public.assert_ca_month_unlocked(new.workspace_id,nullif(new.safe_data->>'paymentDate','')::date);
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;


create trigger ca_month_guard_orders before insert or update or delete on public.orders
  for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_order_events before insert or update or delete on public.order_events
  for each row execute function public.guard_ca_month_mutation();
create trigger ca_month_guard_payout_checks before insert or update or delete on public.payout_checks
  for each row execute function public.guard_ca_month_mutation();
