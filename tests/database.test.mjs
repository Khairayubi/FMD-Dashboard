import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { sampleBody } from '../src/demo.ts'
import { reviewReport } from '../src/reports.ts'

const alice = '11111111-1111-4111-8111-111111111111'
const bob = '22222222-2222-4222-8222-222222222222'
const schema = await readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8')
const view = await readFile(new URL('../supabase/report_columns.sql', import.meta.url), 'utf8')
const example = await readFile(new URL('../examples/report.json', import.meta.url), 'utf8')

test('PostgreSQL enforces report ownership and private change notifications', async (t) => {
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
  await pg.exec(schema)
  await pg.exec(schema)
  const insert = (body) =>
    pg.query('insert into public.device_reports (body) values ($1) returning id,created_at,body', [body])
  const list = async () => (await pg.query('select * from public.device_reports')).rows
  const remove = async () => (await pg.query('delete from public.device_reports returning id')).rows
  const notifications = async () => (await pg.query('select * from realtime.messages')).rows
  const body = sampleBody().replaceAll('\n', '\r\n')
  const columns = async () => (await pg.query('select * from public.lost_device_reports')).rows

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
  await pg.exec('reset role; set role authenticated')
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

  await pg.exec(`set test.uid='${bob}'`)
  assert.deepEqual(await list(), [])
  assert.deepEqual(await remove(), [])
  assert.deepEqual(await notifications(), [])
  assert.deepEqual(await columns(), [])
  const {
    rows: [other],
  } = await insert(reviewReport(example).body)
  assert.deepEqual(await columns(), [
    { id: other.id, created_at: other.created_at, ...JSON.parse(example) },
  ])
  assert.equal((await list())[0].id, other.id)
  await pg.exec(`set test.uid='${alice}'`)
  assert.deepEqual(await remove(), [{ id: saved.id }])
  assert.deepEqual(await list(), [])
  await pg.exec('reset role')
  assert.equal((await list())[0].id, other.id)
  assert.deepEqual(await notifications(), [change, { ...change, topic: 'tracepoint:' + bob }, change])
  await pg.query('delete from auth.users where id=$1', [bob])
  assert.deepEqual(await list(), [])
})
