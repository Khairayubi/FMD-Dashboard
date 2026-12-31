-- Run after schema.sql on PostgreSQL 15+. No records are copied or replaced.
begin;

create or replace view public.lost_device_reports
with (security_invoker = true) as
with parts as (
  select id, created_at,
    regexp_split_to_array(replace(body, E'\r\n', E'\n'),
      '(?in)^[[:blank:]]*saved profiles[[:blank:]]*:[[:blank:]]*$') as sections
  from public.device_reports
), blocks as (
  select id, created_at, sections[2] as saved,
    regexp_split_to_array(sections[1],
      '(?in)^[[:blank:]]*networks[[:blank:]]*:[[:blank:]]*$') as blocks
  from parts
), fields as (
  select id, created_at, blocks[1] as header, blocks[2] as wifi, saved,
    regexp_match(blocks[1], '(?in)^[[:blank:]]*ip[[:blank:]]*:([^\n]*)') as ip_line
  from blocks
)
select id, created_at,
  btrim((regexp_match(header, '(?in)^[[:blank:]]*host[[:blank:]]*:(.*)$'))[1], E' \t') as hostname,
  btrim((regexp_match(header, '(?in)^[[:blank:]]*user[[:blank:]]*:(.*)$'))[1], E' \t') as username,
  btrim((regexp_match(header, '(?in)^[[:blank:]]*model[[:blank:]]*:(.*)$'))[1], E' \t') as model,
  btrim(split_part(ip_line[1], '|', 1), E' \t') as ip,
  btrim(split_part(ip_line[1], '|', 2), E' \t') as location,
  btrim((regexp_match(header, '(?in)^[[:blank:]]*loc[[:blank:]]*:(.*)$'))[1], E' \t') as geo_loc,
  btrim(substring(ip_line[1] from '^[^|]*[|][^|]*[|](.*)$'), E' \t') as org,
  btrim(wifi, E'\n') as networks,
  btrim(saved, E'\n') as profiles
from fields;

revoke all on public.lost_device_reports from public, anon, authenticated;
grant select on public.lost_device_reports to authenticated;

commit;
