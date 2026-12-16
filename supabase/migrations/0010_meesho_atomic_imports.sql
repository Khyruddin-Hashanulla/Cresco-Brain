create table public.meesho_import_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  import_kind text not null check (import_kind in ('orders','payments')),
  file_name text not null,
  file_sha256 text not null check (file_sha256 ~ '^[a-f0-9]{64}$'),
  rows_added integer not null default 0,
  rows_skipped integer not null default 0,
  rows_flagged integer not null default 0,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique(workspace_id, import_kind, file_sha256)
);
create table public.meesho_import_rows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  batch_id uuid not null references public.meesho_import_batches(id) on delete cascade,
  import_kind text not null check (import_kind in ('orders','payments')),
  row_number integer not null check (row_number > 0),
  row_sha256 text not null check (row_sha256 ~ '^[a-f0-9]{64}$'),
  order_reference text not null,
  safe_data jsonb not null,
  flags jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique(batch_id, row_number)
);
create index meesho_import_rows_ref_idx on public.meesho_import_rows(workspace_id, order_reference);
create unique index meesho_import_rows_hash_idx on public.meesho_import_rows(workspace_id, import_kind, row_sha256);
alter table public.meesho_import_batches enable row level security;
alter table public.meesho_import_rows enable row level security;
create policy "meesho batches owner read" on public.meesho_import_batches for select to authenticated using (public.is_workspace_owner(workspace_id));
create policy "meesho rows owner read" on public.meesho_import_rows for select to authenticated using (public.is_workspace_owner(workspace_id));
revoke all on public.meesho_import_batches, public.meesho_import_rows from authenticated;
grant select on public.meesho_import_batches, public.meesho_import_rows to authenticated;

create or replace function public.commit_meesho_import(
  p_workspace_id uuid, p_kind text, p_file_name text, p_file_hash text, p_rows jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_batch_id uuid; added integer := 0; skipped integer := 0; flagged integer := 0; item jsonb; flags jsonb;
begin
  if not public.is_workspace_owner(p_workspace_id) then raise exception 'Owner access required'; end if;
  if p_kind not in ('orders','payments') or p_file_hash !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_rows) <> 'array' then raise exception 'Invalid import payload'; end if;
  insert into public.meesho_import_batches(workspace_id,import_kind,file_name,file_sha256)
  values(p_workspace_id,p_kind,left(p_file_name,255),p_file_hash)
  on conflict(workspace_id,import_kind,file_sha256) do nothing returning id into v_batch_id;
  if v_batch_id is null then
    select id into v_batch_id from public.meesho_import_batches where workspace_id=p_workspace_id and import_kind=p_kind and file_sha256=p_file_hash;
    select count(*) into skipped from jsonb_array_elements(p_rows);
    return jsonb_build_object('batchId',v_batch_id,'added',0,'skipped',skipped,'flagged',0,'alreadyImported',true);
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if coalesce(item->>'orderReference','') = '' or coalesce(item->>'rowHash','') !~ '^[a-f0-9]{64}$' or jsonb_typeof(item->'data') <> 'object' then raise exception 'Invalid row payload'; end if;
    if (p_kind='orders' and (item->'data' - array['sku','product','orderDate','status','quantity','listedAmount','discountedAmount','customerState']) <> '{}'::jsonb)
      or (p_kind='payments' and (item->'data' - array['transactionReference','status','orderDate','paymentDate','estimatedSettlement','saleAmount','returnAmount','returnShippingFee','shippingCharge','commission','fixedFee','warehousingFee','tcs','tds','otherSupportServiceCharges','isFinal']) <> '{}'::jsonb) then raise exception 'Unexpected fields in sanitized row'; end if;
    if exists(select 1 from public.meesho_import_rows r where r.workspace_id=p_workspace_id and r.import_kind=p_kind and r.row_sha256=item->>'rowHash') then
      skipped := skipped+1; continue;
    end if;
    flags := coalesce(item->'flags','[]'::jsonb);
    if exists(select 1 from public.meesho_import_rows r where r.workspace_id=p_workspace_id and r.order_reference=item->>'orderReference' and r.row_sha256<>item->>'rowHash') then
      flags := flags || jsonb_build_array('Existing order reference has a different source row');
    end if;
    if exists(select 1 from jsonb_array_elements(p_rows) x where x->>'orderReference'=item->>'orderReference' and x->>'rowHash'<>item->>'rowHash') then
      flags := flags || jsonb_build_array('Conflicting rows for the same order reference in this file');
    end if;
    insert into public.meesho_import_rows(workspace_id,batch_id,import_kind,row_number,row_sha256,order_reference,safe_data,flags)
    values(p_workspace_id,v_batch_id,p_kind,(item->>'rowNumber')::integer,item->>'rowHash',item->>'orderReference',item->'data',flags);
    added := added+1; if flags <> '[]'::jsonb then flagged := flagged+1; end if;
  end loop;
  update public.meesho_import_batches set rows_added=added,rows_skipped=skipped,rows_flagged=flagged where id=v_batch_id;
  return jsonb_build_object('batchId',v_batch_id,'added',added,'skipped',skipped,'flagged',flagged,'alreadyImported',false);
end $$;
revoke all on function public.commit_meesho_import(uuid,text,text,text,jsonb) from public, anon;
grant execute on function public.commit_meesho_import(uuid,text,text,text,jsonb) to authenticated;
