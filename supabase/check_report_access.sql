-- Read-only. Returns configuration flags only, no account or report data.
select
  has_column_privilege('authenticated', 'public.device_reports', 'body', 'INSERT') as can_save_body,
  has_table_privilege('authenticated', 'public.device_reports', 'SELECT') as can_load_reports,
  has_table_privilege('authenticated', 'public.lost_device_reports', 'SELECT') as can_verify_copy,
  has_column_privilege('anon', 'public.device_reports', 'body', 'INSERT') as anonymous_insert,
  (select relrowsecurity from pg_class where oid = 'public.device_reports'::regclass) as rls_enabled,
  exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'device_reports'
      and policyname = 'Add own reports' and cmd = 'INSERT' and 'authenticated' = any(roles)
  ) as owner_policy,
  exists (
    select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'public.device_reports'::regclass
      and t.tgname = 'tracepoint_structure_report' and t.tgenabled in ('O','A')
      and p.prosecdef
  ) as copy_trigger;
