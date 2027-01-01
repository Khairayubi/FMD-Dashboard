-- Standalone lost_device_reports table. Run this file only, in Supabase SQL Editor.
-- No report rows are dropped, reassigned or copied.
begin;

create table if not exists public.lost_device_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  hostname text, username text, model text, ip text, location text,
  geo_loc text, org text, networks text, profiles text
);

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'lost_device_reports'
      and column_name = 'id' and data_type = 'bigint' and is_identity = 'YES'
  ) or exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'lost_device_reports' and column_name = 'report_id'
  ) then
    raise exception 'Expected the standalone lost_device_reports table, not a view or the older linked copy. No changes made.';
  end if;
end $$;

-- Add the column first, without a default. Never assign old rows to the
-- person running a migration. NULL owners are invisible to the dashboard.
alter table public.lost_device_reports
  add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.lost_device_reports alter column owner_id set default auth.uid();
create index if not exists dashboard_reports_owner_time
  on public.lost_device_reports(owner_id, created_at desc, id desc);

alter table public.lost_device_reports enable row level security;
drop policy if exists "allow_anon_insert" on public.lost_device_reports;
revoke all on public.lost_device_reports from public, anon, authenticated;
grant select, insert, delete on public.lost_device_reports to authenticated;

-- The restrictive policy also bounds any permissive policies left on the table.
drop policy if exists "Dashboard owner boundary" on public.lost_device_reports;
create policy "Dashboard owner boundary" on public.lost_device_reports
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
drop policy if exists "Dashboard read" on public.lost_device_reports;
create policy "Dashboard read" on public.lost_device_reports
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "Dashboard save" on public.lost_device_reports;
create policy "Dashboard save" on public.lost_device_reports
  for insert to authenticated with check (
    owner_id = (select auth.uid()) and created_at = now()
    and nullif(btrim(hostname), '') is not null
    and octet_length(concat(hostname, username, model, ip, location, geo_loc, org, networks, profiles)) <= 131072
  );
drop policy if exists "Dashboard delete" on public.lost_device_reports;
create policy "Dashboard delete" on public.lost_device_reports
  for delete to authenticated using (owner_id = (select auth.uid()));

-- Signal only a refresh, without sending report contents.
create schema if not exists tracepoint_private;
revoke all on schema tracepoint_private from public, anon, authenticated;
create or replace function tracepoint_private.dashboard_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  account uuid;
begin
  if tg_op = 'DELETE' then account := old.owner_id;
  else account := new.owner_id;
  end if;
  if account is not null then
    perform realtime.send('{}'::jsonb, 'changed', 'tracepoint:' || account::text, true);
  end if;
  return null;
end $$;
revoke all on function tracepoint_private.dashboard_change() from public, anon, authenticated;
drop trigger if exists dashboard_reports_changed on public.lost_device_reports;
create trigger dashboard_reports_changed after insert or delete on public.lost_device_reports
  for each row execute function tracepoint_private.dashboard_change();
drop policy if exists "Receive personal report changes" on realtime.messages;
create policy "Receive personal report changes" on realtime.messages for select
  to authenticated using (
    extension = 'broadcast' and (select realtime.topic()) = 'tracepoint:' || (select auth.uid())::text
  );

notify pgrst, 'reload schema';
commit;

select count(*) as total_rows, count(owner_id) as owned_rows,
       count(*) filter (where owner_id is null) as unassigned_rows
from public.lost_device_reports;
