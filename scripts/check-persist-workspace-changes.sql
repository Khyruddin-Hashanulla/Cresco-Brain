\set ON_ERROR_STOP on
begin;

-- Fixed IDs
-- users: owner1 1111..., staff1 2222..., ca1 3333..., owner2 4444...
-- workspaces: w1 aaaa...0001, w2 bbbb...0002
insert into auth.users (id,email,raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','owner1@test.local','{"full_name":"Owner One"}'),
 ('22222222-2222-2222-2222-222222222222','staff1@test.local','{"full_name":"Staff One"}'),
 ('33333333-3333-3333-3333-333333333333','ca1@test.local','{"full_name":"CA One"}'),
 ('44444444-4444-4444-4444-444444444444','owner2@test.local','{"full_name":"Owner Two"}');

insert into public.workspaces (id,name,legal_name,trade_name,created_by,capital,period_start,settings) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','Workspace One','Workspace One Legal','Workspace One','11111111-1111-1111-1111-111111111111',13000,'2026-10-01','{}'),
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2','Workspace Two','Workspace Two Legal','Workspace Two','44444444-4444-4444-4444-444444444444',5000,'2026-10-01','{}');

insert into public.workspace_members (workspace_id,user_id,role,status,email) values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','11111111-1111-1111-1111-111111111111','owner','active','owner1@test.local'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','22222222-2222-2222-2222-222222222222','staff','active','staff1@test.local'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','33333333-3333-3333-3333-333333333333','ca','active','ca1@test.local'),
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2','44444444-4444-4444-4444-444444444444','owner','active','owner2@test.local');

insert into public.products (id,workspace_id,sku,name,hsn,gst_rate,purchase_price,selling_price) values
 ('10000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','P01','Product One','850940',0.18,100,150),
 ('10000000-0000-0000-0000-000000000002','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2','P02','Product Two','850940',0.18,100,150);

insert into public.suppliers (id,workspace_id,name,area,contact,supply_type) values
 ('20000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','Supplier One','Kolkata','s1@test.local','product');

insert into public.purchases (id,workspace_id,supplier_id,purchase_date,invoice_no,payment_mode) values
 ('70000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','20000000-0000-0000-0000-000000000001','2026-11-01','internal-11111111-1111-1111-1111-111111111111','cash');
insert into public.purchase_lines (id,workspace_id,purchase_id,product_id,description,qty,unit_cost,taxable,gst_rate,gst_amount,gst_treatment,total) values
 ('71000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','70000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Legacy line',1,500,500,0,0,'none',500);

insert into public.expenses (id,workspace_id,expense_date,expense_type,description,amount,payment_mode) values
 ('30000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','2026-11-01','QA','Expense one',100,'cash'),
 ('30000000-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','2026-11-02','QA','Expense two',200,'cash');
update public.expenses set payment_status='unpaid' where id in (
 '30000000-0000-0000-0000-000000000001',
 '30000000-0000-0000-0000-000000000002'
);

insert into public.sale_documents (id,workspace_id,type,document_number,document_date,order_id,order_date,platform,tax_type,status,payment_status,settlement_status,stock_return_status,notes) values
 ('40000000-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1','invoice','INV-DRAFT-1','2026-11-01','ORD-DRAFT-1','2026-11-01','offline','igst','draft','pending','not_settled','not_applicable','before');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims','{"email":"owner1@test.local"}', true);

do $$
declare
  payload jsonb;
  changed boolean;
begin
  payload := jsonb_build_object(
    'workspace', jsonb_build_object('capital', 26000, 'settings', jsonb_build_object('assistant','yes'), 'periodStart', '2026-10-01'),
    'products', jsonb_build_array(jsonb_build_object(
      'id','10000000-0000-0000-0000-000000000009','sku','P-NEW','name','New Product',
      'category','Other','hsn','761510','gst_rate',0.18,'purchase_price',100,
      'selling_price',150,'min_stock',1,'status','active'
    )),
    'listings', jsonb_build_array(jsonb_build_object(
      'product_id','10000000-0000-0000-0000-000000000001','platform','meesho',
      'platform_sku','MSKU-NEW','platform_description','Mapped listing','status','active'
    )),
    'suppliers', jsonb_build_array(jsonb_build_object(
      'id','20000000-0000-0000-0000-000000000009','name','New Supplier',
      'area','Kolkata','contact','new@test.local','supply_type','product','status','active'
    )),
    'createdPurchases', jsonb_build_array(jsonb_build_object(
      'id','70000000-0000-0000-0000-000000000009','supplierId','20000000-0000-0000-0000-000000000009',
      'date','2026-11-12','invoiceNo','PUR-NEW','paymentMode','cash',
      'lines', jsonb_build_array(jsonb_build_object(
        'id','71000000-0000-0000-0000-000000000009','productId','10000000-0000-0000-0000-000000000009',
        'description','New product line','qty',1,'unitCost',100,'taxable',100,
        'gstRate',0.18,'gstAmount',18,'total',118,'gstTreatment','added'
      )),
      'initialPayment', jsonb_build_object(
        'id','72000000-0000-0000-0000-000000000009','amount',118,'paymentDate','2026-11-12',
        'method','cash','reference',null,'notes',null,'idempotencyKey','pay-new-1'
      )
    )),
    'purchaseInvoiceUpdates', jsonb_build_array(jsonb_build_object(
      'id','70000000-0000-0000-0000-000000000001','invoiceNo','PUR-FIXED'
    )),
    'purchasePayments', jsonb_build_array(jsonb_build_object(
      'action','record','id','72000000-0000-0000-0000-000000000001',
      'purchaseId','70000000-0000-0000-0000-000000000001','amount',100,
      'paymentDate','2026-11-12','method','upi','reference','UTR-1','notes','Part payment',
      'idempotencyKey','pay-existing-1'
    )),
    'existingSaleDocuments', jsonb_build_array(jsonb_build_object(
      'id','40000000-0000-0000-0000-000000000001','type','invoice','document_number','INV-DRAFT-1',
      'document_date','2026-11-01','order_id','ORD-DRAFT-1','order_date','2026-11-01',
      'platform','offline','customer_state',null,'buyer_type','b2b','buyer_gstin','19ABCDE1234F1Z5',
      'place_of_supply_code',null,'tax_type','igst','status','issued','payment_status','paid',
      'settlement_status','not_settled','stock_return_status','not_applicable','notes','after'
    )),
    'orderActivity', jsonb_build_object(
      'orders', jsonb_build_array(jsonb_build_object(
        'id','80000000-0000-0000-0000-000000000009','order_reference','ORD-NEW-009',
        'platform','offline','product_id','10000000-0000-0000-0000-000000000001','quantity',1,
        'gross_unit_price',118,'discount',0,'order_date','2026-11-12','customer_state','West Bengal',
        'place_of_supply_code','19','status','paid','platform_adjustment',0
      )),
      'documents', jsonb_build_array(jsonb_build_object(
        'id','40000000-0000-0000-0000-000000000009','type','invoice','document_number','INV-NEW-009',
        'document_date','2026-11-12','order_id','ORD-NEW-009','order_date','2026-11-12',
        'platform','offline','customer_state','West Bengal','buyer_type','b2c','buyer_gstin',null,
        'place_of_supply_code','19','tax_type','cgst_sgst','status','issued','payment_status','paid',
        'settlement_status','not_settled','stock_return_status','not_applicable'
      )),
      'lines', jsonb_build_array(jsonb_build_object(
        'id','50000000-0000-0000-0000-000000000009','sale_document_id','40000000-0000-0000-0000-000000000009',
        'product_id','10000000-0000-0000-0000-000000000001','description','Line one','hsn','850940',
        'qty',1,'gross',118,'discount',0,'taxable',100,'tax_rate',0.18,'cgst',9,'sgst',9,'igst',0,'total',118
      )),
      'charges', jsonb_build_array(jsonb_build_object(
        'id','51000000-0000-0000-0000-000000000009','sale_document_id','40000000-0000-0000-0000-000000000009',
        'label','Shipping','hsn',null,'gross',10,'taxable',10,'tax_rate',0,'cgst',0,'sgst',0,'igst',0,'total',10
      )),
      'events', jsonb_build_array(jsonb_build_object(
        'id','81000000-0000-0000-0000-000000000009','order_id','80000000-0000-0000-0000-000000000009',
        'status','paid','event_date','2026-11-12','amount',118,'note',null,'created_at','2026-11-12T00:00:00Z'
      )),
      'checks', jsonb_build_array(jsonb_build_object(
        'id','82000000-0000-0000-0000-000000000009','platform','offline',
        'period_start','2026-11-12','period_end','2026-11-12','expected_total',118,'actual_total',118,
        'difference',0,'order_ids',jsonb_build_array('80000000-0000-0000-0000-000000000009'),
        'note',null,'created_at','2026-11-12T00:00:00Z'
      )),
      'removedEventIds', '[]'::jsonb
    ),
    'expenses', jsonb_build_array(
      jsonb_build_object(
        'id','30000000-0000-0000-0000-000000000001','expense_date','2026-11-01','expense_type','QA',
        'description','Expense one paid','amount',100,'payment_mode','cash','include_in_cash_flow',true,
        'payment_status','paid','payment_date','2026-11-12'
      ),
      jsonb_build_object(
        'id','30000000-0000-0000-0000-000000000002','expense_date','2026-11-02','expense_type','QA',
        'description','Expense two changed','amount',200,'payment_mode','cash','include_in_cash_flow',true
      ),
      jsonb_build_object(
        'id','30000000-0000-0000-0000-000000000009','expense_date','2026-11-12','expense_type','QA',
        'description','New expense','amount',50,'payment_mode','upi','include_in_cash_flow',true,
        'payment_status','paid','payment_date','2026-11-12'
      )
    ),
    'importBatches', jsonb_build_array(jsonb_build_object(
      'id','60000000-0000-0000-0000-000000000009','platform','meesho',
      'source_type','manual','status','mapping','row_count',1
    )),
    'importRows', jsonb_build_array(jsonb_build_object(
      'id','61000000-0000-0000-0000-000000000009','batch_id','60000000-0000-0000-0000-000000000009',
      'platform','meesho','source_line_no',1,'platform_order_id','QA-NEW-1','platform_sku','SKU-1',
      'description','raw row','hsn','761510','qty',1,'gross',100,'discount',0,'taxable',100,'tax',0,
      'total',100,'suggested_product_id',null,'mapped_product_id',null,'confidence',1,'status','ready',
      'issues','[]'::jsonb,
      'raw_payload', jsonb_build_object('documentDate','2026-11-12','orderDate','2026-11-12','customerState','West Bengal','placeOfSupplyCode','19','taxType','igst')
    )),
    'inventoryAdjustments', jsonb_build_array(jsonb_build_object(
      'id','90000000-0000-0000-0000-000000000009','productId','10000000-0000-0000-0000-000000000009',
      'date','2026-11-12','quantityDelta',2,'unitCost',100,'reason','Opening stock','notes',null
    ))
  );

  perform public.persist_workspace_changes('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', payload);

  select capital = 26000 and settings->>'assistant' = 'yes' and period_start = '2026-10-01' into changed from public.workspaces
    where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';
  if not coalesce(changed, false) then raise exception 'FAIL workspace update'; end if;
  if not exists (select 1 from public.products where id = '10000000-0000-0000-0000-000000000009') then raise exception 'FAIL new product'; end if;
  if not exists (select 1 from public.platform_listings where platform_sku = 'MSKU-NEW' and product_id = '10000000-0000-0000-0000-000000000001') then raise exception 'FAIL listing'; end if;
  if not exists (select 1 from public.suppliers where id = '20000000-0000-0000-0000-000000000009') then raise exception 'FAIL supplier'; end if;
  if not exists (select 1 from public.purchases where id = '70000000-0000-0000-0000-000000000009' and invoice_no = 'PUR-NEW') then raise exception 'FAIL created purchase'; end if;
  if not exists (select 1 from public.purchase_lines where id = '71000000-0000-0000-0000-000000000009' and gst_treatment = 'added') then raise exception 'FAIL purchase line'; end if;
  if not exists (select 1 from public.purchase_payments where id = '72000000-0000-0000-0000-000000000009' and status = 'posted' and amount = 118) then raise exception 'FAIL initial payment'; end if;
  if not exists (select 1 from public.purchases where id = '70000000-0000-0000-0000-000000000001' and invoice_no = 'PUR-FIXED') then raise exception 'FAIL invoice correction'; end if;
  if not exists (select 1 from public.purchase_payments where id = '72000000-0000-0000-0000-000000000001' and status = 'posted' and amount = 100) then raise exception 'FAIL existing purchase payment'; end if;
  if not exists (select 1 from public.sale_documents where id = '40000000-0000-0000-0000-000000000001' and status = 'issued' and notes = 'after' and buyer_type = 'b2b' and buyer_gstin = '19ABCDE1234F1Z5') then raise exception 'FAIL existing sale document'; end if;
  if not exists (select 1 from public.sale_documents where id = '40000000-0000-0000-0000-000000000009' and document_number = 'INV-NEW-009') then raise exception 'FAIL new sale document'; end if;
  if not exists (select 1 from public.sale_lines where id = '50000000-0000-0000-0000-000000000009') then raise exception 'FAIL new sale line'; end if;
  if not exists (select 1 from public.sale_charges where id = '51000000-0000-0000-0000-000000000009') then raise exception 'FAIL new sale charge'; end if;
  if not exists (select 1 from public.orders where id = '80000000-0000-0000-0000-000000000009' and status = 'paid') then raise exception 'FAIL order'; end if;
  if not exists (select 1 from public.order_events where id = '81000000-0000-0000-0000-000000000009') then raise exception 'FAIL order event'; end if;
  if not exists (select 1 from public.payout_checks where id = '82000000-0000-0000-0000-000000000009') then raise exception 'FAIL payout check'; end if;
  if not exists (select 1 from public.expenses where id = '30000000-0000-0000-0000-000000000001' and payment_status = 'paid' and payment_date = '2026-11-12' and description = 'Expense one paid') then raise exception 'FAIL expense paid update'; end if;
  if not exists (select 1 from public.expenses where id = '30000000-0000-0000-0000-000000000002' and payment_status = 'unpaid' and payment_date is null and description = 'Expense two changed') then raise exception 'FAIL expense partial update preserved payment fields'; end if;
  if not exists (select 1 from public.expenses where id = '30000000-0000-0000-0000-000000000009' and payment_status = 'paid') then raise exception 'FAIL new expense'; end if;
  if not exists (select 1 from public.import_batches where id = '60000000-0000-0000-0000-000000000009' and row_count = 1) then raise exception 'FAIL import batch'; end if;
  if not exists (select 1 from public.import_rows where id = '61000000-0000-0000-0000-000000000009' and platform_sku = 'SKU-1') then raise exception 'FAIL import row'; end if;
  if not exists (select 1 from public.inventory_adjustments where id = '90000000-0000-0000-0000-000000000009' and quantity_delta = 2) then raise exception 'FAIL adjustment'; end if;
  raise notice 'PASS persist_workspace_changes full success path';
end $$;

do $$
declare
  payload jsonb;
  failed boolean := false;
  n int;
begin
  payload := jsonb_build_object(
    'workspace', jsonb_build_object('capital', 100, 'settings', '{}'::jsonb, 'periodStart', '2026-09-01'),
    'products', jsonb_build_array(jsonb_build_object(
      'id','10000000-0000-0000-0000-000000000010','sku','P-ROLLBACK','name','Rollback Product',
      'category','Other','hsn','850940','gst_rate',0.18,'purchase_price',100,
      'selling_price',150,'min_stock',1,'status','active'
    )),
    'expenses', jsonb_build_array(jsonb_build_object(
      'id','30000000-0000-0000-0000-000000000010','expense_date','2026-11-12','expense_type','QA',
      'description','Rollback expense','amount',10,'payment_mode','cash','include_in_cash_flow',true
    )),
    'importBatches', jsonb_build_array(jsonb_build_object(
      'id','60000000-0000-0000-0000-000000000010','platform','meesho',
      'source_type','manual','status','mapping','row_count',1
    )),
    'importRows', jsonb_build_array(jsonb_build_object(
      'id','61000000-0000-0000-0000-000000000010','batch_id','60000000-0000-0000-0000-000000000010',
      'platform','meesho','source_line_no',1,'platform_order_id','QA-ROLLBACK-1','platform_sku','SKU-R',
      'description','rollback row','hsn','850940','qty',1,'gross',10,'discount',0,'taxable',10,'tax',0,
      'total',10,'suggested_product_id',null,'mapped_product_id',null,'confidence',1,'status','needs_review',
      'issues','[]'::jsonb,'raw_payload','{}'::jsonb
    )),
    'inventoryAdjustments', jsonb_build_array(jsonb_build_object(
      'id','90000000-0000-0000-0000-000000000010','productId','10000000-0000-0000-0000-000000000010',
      'date','2026-11-12','quantityDelta',-5,'unitCost',100,'reason','Bad rollback','notes',null
    ))
  );

  begin
    perform public.persist_workspace_changes('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', payload);
  exception when check_violation then
    failed := true;
  end;
  if not failed then raise exception 'FAIL rollback payload should have failed'; end if;
  if (select capital from public.workspaces where id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1') <> 26000 then raise exception 'FAIL workspace was not rolled back'; end if;
  if exists (select 1 from public.products where id='10000000-0000-0000-0000-000000000010') then raise exception 'FAIL product was not rolled back'; end if;
  if exists (select 1 from public.expenses where id='30000000-0000-0000-0000-000000000010') then raise exception 'FAIL expense was not rolled back'; end if;
  if exists (select 1 from public.import_batches where id='60000000-0000-0000-0000-000000000010') then raise exception 'FAIL import batch was not rolled back'; end if;
  if exists (select 1 from public.import_rows where id='61000000-0000-0000-0000-000000000010') then raise exception 'FAIL import row was not rolled back'; end if;
  if exists (select 1 from public.inventory_adjustments where id='90000000-0000-0000-0000-000000000010') then raise exception 'FAIL adjustment was not rolled back'; end if;
  raise notice 'PASS persist_workspace_changes rolls back all earlier writes on failure';

  payload := jsonb_set(payload, '{inventoryAdjustments,0,quantityDelta}', '1'::jsonb);
  perform public.persist_workspace_changes('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', payload);
  perform public.persist_workspace_changes('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', payload);
  select count(*) into n from public.products where id='10000000-0000-0000-0000-000000000010';
  if n <> 1 then raise exception 'FAIL retry duplicated product (%)', n; end if;
  select count(*) into n from public.expenses where id='30000000-0000-0000-0000-000000000010';
  if n <> 1 then raise exception 'FAIL retry duplicated expense (%)', n; end if;
  select count(*) into n from public.inventory_adjustments where id='90000000-0000-0000-0000-000000000010';
  if n <> 1 then raise exception 'FAIL retry duplicated adjustment (%)', n; end if;
  raise notice 'PASS persist_workspace_changes retry is idempotent';

  begin
    perform public.persist_workspace_changes('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', jsonb_build_object(
      'products', jsonb_build_array(jsonb_build_object(
        'id','10000000-0000-0000-0000-000000000002','sku','P02-HACK','name','Cross Workspace',
        'category','Other','hsn','850940','gst_rate',0.18,'purchase_price',100,
        'selling_price',150,'min_stock',1,'status','active'
      ))
    ));
    raise exception 'FAIL cross-workspace product upsert silently succeeded';
  exception when insufficient_privilege or foreign_key_violation or unique_violation then
    null;
  end;
  if exists (select 1 from public.products where id='10000000-0000-0000-0000-000000000002' and name='Cross Workspace') then
    raise exception 'FAIL cross-workspace product changed';
  end if;
  raise notice 'PASS persist_workspace_changes rejects cross-workspace product id';
end $$;

do $$
declare
  failed boolean := false;
begin
  perform set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333', true);
  perform set_config('request.jwt.claims','{"email":"ca1@test.local"}', true);
  begin
    perform public.persist_workspace_changes('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', jsonb_build_object(
      'workspace', jsonb_build_object('capital', 1, 'settings', '{}'::jsonb, 'periodStart', '2026-09-01')
    ));
  exception when insufficient_privilege then
    failed := true;
  end;
  if not failed then raise exception 'FAIL CA was allowed to call persist_workspace_changes'; end if;
  raise notice 'PASS persist_workspace_changes blocks CA writes';
end $$;

rollback;
