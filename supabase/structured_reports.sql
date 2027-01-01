-- Run in Supabase SQL Editor after schema.sql and report_columns.sql.
-- The dashboard still owns all saves and deletes through device_reports.
begin;

lock table public.device_reports in share row exclusive mode;

do $$
declare
  kind "char";
begin
  select relkind into kind from pg_class where oid = to_regclass('public.lost_device_reports');
  if kind is null then
    raise exception 'Missing report view. Run report_columns.sql first.';
  elsif kind = 'v' and exists (
    select 1 from information_schema.view_table_usage
    where view_schema = 'public' and view_name = 'lost_device_reports'
      and table_schema = 'public' and table_name = 'device_reports'
  ) then
    -- Retain the existing parser and its dependencies. Do not drop any rows or views.
    alter view public.lost_device_reports set schema tracepoint_private;
    revoke all on tracepoint_private.lost_device_reports from public, anon, authenticated;
  elsif kind <> 'r' or not exists (
    select 1 from pg_trigger where tgrelid = 'public.device_reports'::regclass
      and tgname = 'tracepoint_structure_report'
      and tgfoid = to_regprocedure('tracepoint_private.structure_report()')
  ) then
    raise exception 'Unexpected existing lost_device_reports object. No changes made. Check its structure before migrating.';
  end if;
end $$;

create table if not exists public.lost_device_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  hostname text,
  username text,
  model text,
  ip text,
  location text,
  geo_loc text,
  org text,
  networks text,
  profiles text,
  report_id uuid not null unique references public.device_reports(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade
);
create index if not exists lost_reports_owner_date
  on public.lost_device_reports(owner_id, created_at desc);
alter table public.lost_device_reports enable row level security;
revoke all on public.lost_device_reports from public, anon, authenticated;
grant select on public.lost_device_reports to authenticated;
drop policy if exists "Read own structured reports" on public.lost_device_reports;
create policy "Read own structured reports" on public.lost_device_reports
  for select to authenticated using (owner_id = (select auth.uid()));

-- Only database triggers maintain the structured copy.
create or replace function tracepoint_private.structure_report()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.lost_device_reports
    (report_id, owner_id, created_at, hostname, username, model, ip, location, geo_loc, org, networks, profiles)
  select v.id, new.owner_id, v.created_at, v.hostname, v.username, v.model, v.ip,
         v.location, v.geo_loc, v.org, v.networks, v.profiles
  from tracepoint_private.lost_device_reports v where v.id = new.id;
  if not found then raise exception 'Report could not be structured'; end if;
  return null;
end $$;
revoke all on function tracepoint_private.structure_report() from public, anon, authenticated;
drop trigger if exists tracepoint_structure_report on public.device_reports;
create trigger tracepoint_structure_report after insert on public.device_reports
  for each row execute function tracepoint_private.structure_report();

insert into public.lost_device_reports
  (report_id, owner_id, created_at, hostname, username, model, ip, location, geo_loc, org, networks, profiles)
select v.id, d.owner_id, v.created_at, v.hostname, v.username, v.model, v.ip,
       v.location, v.geo_loc, v.org, v.networks, v.profiles
from tracepoint_private.lost_device_reports v join public.device_reports d on d.id = v.id
where not exists (select 1 from public.lost_device_reports r where r.report_id = v.id);

notify pgrst, 'reload schema';
commit;

select t.table_type, c.relrowsecurity as rls_enabled,
       (select count(*) from public.device_reports) as original_count,
       (select count(*) from public.lost_device_reports) as structured_count
from information_schema.tables t join pg_class c on c.oid = 'public.lost_device_reports'::regclass
where t.table_schema = 'public' and t.table_name = 'lost_device_reports';
