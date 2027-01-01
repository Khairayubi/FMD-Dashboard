import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { configure, reportFailure, reportStore } from '../src/storage.ts'
import { sampleBody } from '../src/demo.ts'
import { reportDetails, parseReport, dashboardRow } from '../src/reports.ts'

test('verification reads just the signed-in report metadata and distinguishes failures', async () => {
  const report = { id: '108', host: 'DASHBOARD-TEST', created_at: '2026-01-02T00:00:00Z' }
  const match = { id: 108, hostname: report.host, created_at: '2026-01-02T00:00:00+00:00' }
  const replies = [[match], [], [{ ...match, hostname: 'other' }]]
  const requests = []
  const client = createClient('https://example.supabase.co', 'sb_publishable_example', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        requests.push([init.method, new URL(input)])
        return replies.length
          ? Response.json(replies.shift())
          : Response.json({ code: '42501' }, { status: 403 })
      },
    },
  })
  const store = reportStore(client)
  for (const status of ['matched', 'missing', 'mismatch']) {
    assert.equal(await store.verifyStructuredReport(report), status)
  }
  await assert.rejects(store.verifyStructuredReport(report))
  for (const [method, url] of requests) {
    assert.equal(method, 'GET')
    assert.equal(url.pathname, '/rest/v1/lost_device_reports')
    assert.equal(url.searchParams.get('id'), 'eq.' + report.id)
    assert.equal(url.searchParams.get('select'), 'id::text,created_at,hostname')
  }
})

test('save errors distinguish permissions, schema and session failures without exposing a row', () => {
  for (const [code, message] of [
    ['42501', /denied access/],
    ['PGRST205', /device_reports/],
    ['PGRST301', /session/],
    ['23514', /128 KB/],
    ['', /unconfirmed/],
  ]) {
    const reason = { code, message: 'private text', details: 'private report' }
    assert.match(reportFailure('save', reason), message)
    assert.doesNotMatch(reportFailure('save', reason), /private/)
    assert.doesNotMatch(reportFailure('load', reason), /private/)
  }
})

test('an empty or mismatched response cannot confirm a dashboard save', async () => {
  const replies = [null, { id: 'x', created_at: '2026-01-01', body: 'a different report' }]
  const client = createClient('https://example.supabase.co', 'sb_publishable_example', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async () => Response.json(replies.shift()) },
  })
  const store = reportStore(client)
  for (let i = 0; i < 2; i++)
    await assert.rejects(store.postReport(sampleBody()), /Missing save confirmation/)
})

test('demo is only selected for blank settings', () => {
  assert.deepEqual(configure('  ', ''), { db: null, error: '' })
  for (const [url, key] of [
    ['https://example.supabase.co', ''],
    ['', 'sb_publishable_example'],
    ['https://example.supabase.co', 'sb_secret_example'],
    ['invalid-url', 'sb_publishable_example'],
    ['https://example.supabase.co/rest/v1', 'sb_publishable_example'],
  ]) {
    const result = configure(url, key)
    assert.equal(result.db, null)
    assert.ok(result.error)
  }
})

test('demo reports survive refresh in the same tab and can be removed', async (t) => {
  const memory = new Map()
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key) => memory.get(key),
      setItem: (key, value) => memory.set(key, value),
    },
  })
  t.after(() => {
    delete globalThis.sessionStorage
  })
  const store = reportStore(null)
  const row = await store.postReport(sampleBody())
  assert.deepEqual(await reportStore(null).readReports(), [row])
  await store.removeReport(row.id)
  assert.deepEqual(await store.readReports(), [])
})

test('Supabase SDK uses the expected REST columns, page offsets and ownership defaults', async () => {
  const requests = []
  const details = reportDetails(sampleBody())
  const account = crypto.randomUUID()
  const row = { id: '9007199254740993', ...details, created_at: new Date().toISOString() }
  const firstPage = Array.from({ length: 100 }, (_, i) => ({ ...row, id: i + 1 }))
  const replies = [firstPage, [row], row, { id: row.id }]
  const client = createClient('https://example.supabase.co', 'sb_publishable_example', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input)
        requests.push({ url, method: init.method, body: init.body })
        return Response.json(replies.shift())
      },
    },
  })
  const store = reportStore(client)
  await assert.rejects(store.readReports(), /Sign in/)
  const rows = await store.readReports(account)
  assert.equal(rows.length, 101)
  assert.equal(rows[0].id, '1')
  assert.deepEqual(rows.at(-1), dashboardRow(row))
  assert.deepEqual(parseReport(rows.at(-1)).networks, parseReport({ body: sampleBody() }).networks)
  assert.deepEqual(await store.postReport(sampleBody()), dashboardRow(row))
  await store.removeReport(row.id)
  assert.deepEqual(
    requests.map((r) => r.method),
    ['GET', 'GET', 'POST', 'DELETE'],
  )
  assert.ok(requests.every((r) => r.url.pathname === '/rest/v1/lost_device_reports'))
  assert.equal(
    requests[0].url.searchParams.get('select'),
    'id::text,created_at,hostname,username,model,ip,location,geo_loc,org,networks,profiles',
  )
  assert.equal(requests[1].url.searchParams.get('owner_id'), 'eq.' + account)
  assert.equal(requests[0].url.searchParams.get('order'), 'created_at.desc,id.desc')
  assert.equal(requests[1].url.searchParams.get('offset'), '100')
  assert.deepEqual(JSON.parse(requests[2].body), details)
  assert.equal(requests[3].url.searchParams.get('id'), 'eq.' + row.id)
})
