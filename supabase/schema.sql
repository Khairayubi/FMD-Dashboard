-- Run in the Supabase SQL Editor. Safe to rerun on the Tracepoint schema.
begin;

create table if not exists public.device_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  body text not null check (
    octet_length(body) between 1 and 131072
    and body ~* '(^|\n)[[:blank:]]*host[[:blank:]]*:[[:blank:]]*[^[:space:]]'
  )
);

create index if not exists device_reports_owner_date
  on public.device_reports (owner_id, created_at desc, id desc);

alter table public.device_reports enable row level security;
revoke all on table public.device_reports from public, anon, authenticated;
grant select, delete on table public.device_reports to authenticated;
-- Only the body comes from the client. The database assigns the owner, ID and timestamp.
grant insert (body) on table public.device_reports to authenticated;

drop policy if exists "Read own reports" on public.device_reports;
create policy "Read own reports" on public.device_reports for select
  to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "Add own reports" on public.device_reports;
create policy "Add own reports" on public.device_reports for insert
  to authenticated with check (owner_id = (select auth.uid()));

drop policy if exists "Remove own reports" on public.device_reports;
create policy "Remove own reports" on public.device_reports for delete
  to authenticated using (owner_id = (select auth.uid()));

-- Send only a change notification. Data is always fetched through the policies above.
create schema if not exists tracepoint_private;
revoke all on schema tracepoint_private from public, anon, authenticated;
create or replace function tracepoint_private.notify_report_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  account uuid;
begin
  if tg_op = 'DELETE' then
    account := old.owner_id;
  else
    account := new.owner_id;
  end if;
  perform realtime.send('{}'::jsonb, 'changed', 'tracepoint:' || account::text, true);
  return null;
end;
$$;
revoke all on function tracepoint_private.notify_report_change() from public, anon, authenticated;

drop trigger if exists tracepoint_reports_changed on public.device_reports;
create trigger tracepoint_reports_changed
  after insert or delete on public.device_reports
  for each row execute function tracepoint_private.notify_report_change();

drop policy if exists "Receive personal report changes" on realtime.messages;
create policy "Receive personal report changes" on realtime.messages for select
  to authenticated using (
    extension = 'broadcast'
    and (select realtime.topic()) = 'tracepoint:' || (select auth.uid())::text
  );

commit;
