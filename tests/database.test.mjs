import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { sampleBody } from '../src/demo.ts'
import { dashboardRow, parseReport, reportFields, reportDetails, reviewReport } from '../src/reports.ts'

const alice = '11111111-1111-4111-8111-111111111111'
const bob = '22222222-2222-4222-8222-222222222222'
const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8')
const view = await readFile(new URL('../supabase/report_columns.sql', import.meta.url), 'utf8')
const migration = await readFile(new URL('../supabase/structured_reports.sql', import.meta.url), 'utf8')
const example = await readFile(new URL('../examples/report.json', import.meta.url), 'utf8')
const access = await readFile(new URL('../supabase/check_report_access.sql', import.meta.url), 'utf8')

const standalone = await readFile(new URL('../supabase/dashboard.sql', import.meta.url), 'utf8')

async function localDatabase(t) {
  const pg = new PGlite()
  t.after(() => pg.close())
  // Model Supabase's auth context and Realtime functions on an empty, local Postgres.
  await pg.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${alice}'), ('${bob}');
    create function auth.uid() returns uuid language sql stable
      as $$select current_setting('test.uid',true)::uuid$$;
    create schema realtime;
    create function realtime.topic() returns text language sql stable
      as $$select current_setting('test.topic',true)$$;
    create table realtime.messages(extension text, topic text, event text, payload jsonb, private boolean);
    alter table realtime.messages enable row level security;
    grant usage on schema auth,realtime to authenticated;
    grant select on realtime.messages to authenticated;
    create function realtime.send(jsonb,text,text,boolean) returns void language sql
      as $$insert into realtime.messages values ('broadcast',$3,$2,$1,$4)$$;
  `)
  return pg
}

test('insert-only RLS hides existing rows before the optional legacy migration', async (t) => {
  const pg = await localDatabase(t)
  await pg.exec(`
    create table public.lost_device_reports (
      id bigint generated always as identity primary key,
      created_at timestamptz not null default now(),
      hostname text, username text, model text, ip text, location text,
      geo_loc text, org text, networks text, profiles text
    );
    insert into public.lost_device_reports(hostname) values ('UNASSIGNED');
    alter table public.lost_device_reports enable row level security;
    grant all on public.lost_device_reports to anon, authenticated;
    create policy allow_anon_insert on public.lost_device_reports for insert to anon, authenticated with check (true);
  `)
  // Before any historical migration, the supplied insert-only policy hides the existing row.
  const read = async () =>
    pg.query(
      'select id::text,created_at,hostname,username,model,ip,location,geo_loc,org,networks,profiles from public.lost_device_reports order by created_at desc,id desc',
    )
  assert.equal((await read()).rows.length, 1)
  await pg.exec('set role authenticated')
  assert.deepEqual((await read()).rows, [])
  await pg.exec('reset role; set role anon')
  assert.deepEqual((await read()).rows, [])
  await pg.exec('reset role')
  for (let i = 0; i < 2; i++) {
    const result = await pg.exec(standalone)
    assert.deepEqual(result.at(-1).rows, [{ total_rows: 1, owned_rows: 0, unassigned_rows: 1 }])
  }
  const list = async () => (await pg.query('select * from public.lost_device_reports')).rows
  const insert = async () =>
    pg.query("insert into public.lost_device_reports(hostname) values ('LAB') returning *")
  await pg.exec('set role anon')
  await assert.rejects(list(), /permission denied/)
  await assert.rejects(insert(), /permission denied/)
  await pg.exec(
    `reset role; set role authenticated; set test.uid='${alice}'; set test.topic='tracepoint:${alice}'`,
  )
  assert.deepEqual(await list(), [])
  const fields = reportDetails(reviewReport(example).body)
  const result = await pg.query(
    'insert into public.lost_device_reports (' +
      reportFields.join(',') +
      ') values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id::text,created_at, hostname',
    reportFields.map((k) => fields[k]),
  )
  const [stored] = await list()
  assert.equal(stored.owner_id, alice)
  const report = parseReport(dashboardRow(stored))
  assert.equal(report.id, result.rows[0].id)
  assert.equal(report.host, 'LAB-PC')
  assert.equal(report.provider, 'Example Internet')
  assert.equal(report.networks[0].ssid, 'Example WiFi')
  assert.deepEqual(report.profiles, ['Example WiFi'])
  assert.deepEqual(report.coords, [24.86, 67.01])
  assert.deepEqual((await pg.query('select event,payload from realtime.messages')).rows, [
    { event: 'changed', payload: {} },
  ])
  await assert.rejects(
    pg.query("insert into public.lost_device_reports(hostname,owner_id) values ('TEST',$1)", [bob]),
    /row-level security/,
  )
  await pg.exec(`set test.uid='${bob}'`)
  assert.deepEqual(await list(), [])
  assert.equal((await pg.query('delete from public.lost_device_reports returning id')).rows.length, 0)
  const empty = parseReport(dashboardRow((await insert()).rows[0]))
  assert.equal(empty.host, 'LAB')
  assert.deepEqual(empty.networks, [])
  await pg.exec(`set test.uid='${alice}'`)
  assert.equal((await pg.query('delete from public.lost_device_reports returning id')).rows.length, 1)
  await pg.exec('reset role')
  assert.deepEqual((await list()).map((r) => r.hostname).sort(), ['LAB', 'UNASSIGNED'])
})

test('legacy PostgreSQL setup enforces report ownership and private change notifications', async (t) => {
  const pg = await localDatabase(t)
  await pg.exec(schema)
  await pg.exec(schema)
  const insert = (body) =>
    pg.query('insert into public.device_reports (body) values ($1) returning id,created_at,body', [body])
  const list = async () => (await pg.query('select * from public.device_reports')).rows
  const remove = async () => (await pg.query('delete from public.device_reports returning id')).rows
  const notifications = async () => (await pg.query('select * from realtime.messages')).rows
  const body = sampleBody().replaceAll('\n', '\r\n')
  const columns = async () => (await pg.query('select * from public.lost_device_reports')).rows
  const checkReadOnly = () =>
    assert.rejects(
      pg.query("insert into public.lost_device_reports (hostname) values ('TEST')"),
      /permission denied|cannot insert/,
    )

  await pg.exec('set role anon')
  await assert.rejects(list(), /permission denied/)
  await assert.rejects(insert(body), /permission denied/)
  await assert.rejects(remove(), /permission denied/)

  await pg.exec(
    `reset role; set role authenticated; set test.uid='${alice}'; set test.topic='tracepoint:${alice}'`,
  )
  const {
    rows: [saved],
  } = await insert(body)
  assert.equal(saved.body, body)
  assert.ok(saved.created_at)
  assert.equal((await list())[0].owner_id, alice)
  await pg.exec('reset role')
  await pg.exec(view)
  await pg.exec(view)
  await pg.exec('set role anon')
  await assert.rejects(columns(), /permission denied/)
  await checkReadOnly()
  await pg.exec('reset role; set role authenticated')
  await checkReadOnly()
  const [legacy] = await columns()
  assert.equal(legacy.id, saved.id)
  assert.equal(legacy.hostname, 'LAPTOP-8F2K9A')
  assert.equal(legacy.org, 'Comcast Cable Communications, LLC')
  assert.match(legacy.networks, /Studio_5G/)
  assert.match(legacy.profiles, /Airport_Free_WiFi/)
  await assert.rejects(
    pg.query('delete from public.lost_device_reports'),
    /permission denied|cannot delete/,
  )
  await assert.rejects(insert('missing host'), /check constraint/)
  await assert.rejects(insert(body + 'é'.repeat(65536)), /check constraint/)
  await assert.rejects(
    pg.query('insert into device_reports (body,owner_id) values ($1,$2)', [body, bob]),
    /permission denied/,
  )
  await assert.rejects(pg.query('update device_reports set body=$1', [body]), /permission denied/)
  const change = {
    extension: 'broadcast',
    topic: 'tracepoint:' + alice,
    event: 'changed',
    private: true,
    payload: {},
  }
  assert.deepEqual(await notifications(), [change])

  await pg.exec('reset role')
  // An unrelated existing table must never be repurposed or deleted.
  await pg.exec(`
    alter view public.lost_device_reports rename to prior_view;
    create table public.lost_device_reports (sample text);
    insert into public.lost_device_reports values ('preserve me');
  `)
  await assert.rejects(pg.exec(migration), /Unexpected existing/)
  await pg.exec('rollback')
  assert.deepEqual(await columns(), [{ sample: 'preserve me' }])
  await pg.exec(`
    drop table public.lost_device_reports;
    alter view public.prior_view rename to lost_device_reports;
  `)
  for (let i = 0; i < 2; i++) {
    const result = await pg.exec(migration)
    assert.deepEqual(result.at(-1).rows, [
      { table_type: 'BASE TABLE', rls_enabled: true, original_count: 1, structured_count: 1 },
    ])
  }
  assert.deepEqual((await pg.query(access)).rows, [
    {
      can_save_body: true,
      can_load_reports: true,
      can_verify_copy: true,
      anonymous_insert: false,
      rls_enabled: true,
      owner_policy: true,
      copy_trigger: true,
    },
  ])
  await pg.exec('set role anon')
  await assert.rejects(columns(), /permission denied/)
  await checkReadOnly()
  await pg.exec('reset role; set role authenticated')
  await checkReadOnly()
  await assert.rejects(pg.query('delete from public.lost_device_reports'), /permission denied/)
  const [migrated] = await columns()
  assert.deepEqual(migrated, { ...legacy, id: 1, report_id: saved.id, owner_id: alice })

  await pg.exec(`set test.uid='${bob}'`)
  assert.deepEqual(await list(), [])
  assert.deepEqual(await remove(), [])
  assert.deepEqual(await notifications(), [])
  assert.deepEqual(await columns(), [])
  const {
    rows: [other],
  } = await insert(reviewReport(example).body)
  assert.deepEqual(await columns(), [
    { id: 2, report_id: other.id, owner_id: bob, created_at: other.created_at, ...JSON.parse(example) },
  ])
  assert.equal((await list())[0].id, other.id)
  await pg.exec(`set test.uid='${alice}'`)
  assert.deepEqual(await remove(), [{ id: saved.id }])
  assert.deepEqual(await columns(), [])
  assert.deepEqual(await list(), [])
  await pg.exec('reset role')
  assert.equal((await list())[0].id, other.id)
  assert.deepEqual(await notifications(), [change, { ...change, topic: 'tracepoint:' + bob }, change])
  await pg.query('delete from auth.users where id=$1', [bob])
  assert.deepEqual(await list(), [])
  assert.deepEqual(await columns(), [])
})
