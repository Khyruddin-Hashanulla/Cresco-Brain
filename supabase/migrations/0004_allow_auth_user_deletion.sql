-- Auth users may be deleted from the Supabase dashboard. Keep the workspace
-- and its accounting data, but clear the creator reference when that account
-- is removed. Workspace memberships continue to cascade as defined in 0001.
alter table public.workspaces
  alter column created_by drop not null;

alter table public.workspaces
  drop constraint if exists workspaces_created_by_fkey;

alter table public.workspaces
  add constraint workspaces_created_by_fkey
  foreign key (created_by)
  references auth.users (id)
  on delete set null;
