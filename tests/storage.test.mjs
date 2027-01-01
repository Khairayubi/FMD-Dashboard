import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { configure, reportFailure, reportStore } from '../src/storage.ts'
import { sampleBody } from '../src/demo.ts'
import { reportDetails, parseReport, dashboardRow, reviewReport } from '../src/reports.ts'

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
  const row = await store.saveDemo(sampleBody())
  assert.deepEqual(await reportStore(null).readReports(), [row])
  await store.removeDemo(row.id)
  assert.deepEqual(await store.readReports(), [])
})

test('Supabase SDK uses the expected REST columns, page offsets and no metadata filters', async () => {
  const requests = []
  const details = reportDetails(sampleBody())
  const account = crypto.randomUUID()
  const row = { id: '9007199254740993', ...details, created_at: new Date().toISOString() }
  const firstPage = Array.from({ length: 100 }, (_, i) => ({ ...row, id: i + 1 }))
  const replies = [firstPage, [row], []]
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
  assert.deepEqual(await store.readReports(account), [])
  await assert.rejects(store.saveDemo(sampleBody()), /disabled/)
  await assert.rejects(store.removeDemo(row.id), /read-only/)
  assert.deepEqual(
    requests.map((r) => r.method),
    ['GET', 'GET', 'GET'],
  )
  assert.ok(requests.every((r) => r.url.pathname === '/rest/v1/lost_device_reports'))
  assert.equal(
    requests[0].url.searchParams.get('select'),
    'id::text,created_at,hostname,username,model,ip,location,geo_loc,org,networks,profiles',
  )
  assert.equal(requests[1].url.searchParams.has('owner_id'), false)
  assert.equal(requests[0].url.searchParams.get('order'), 'created_at.desc,id.desc')
  assert.equal(requests[1].url.searchParams.get('offset'), '100')
})

test('access failures stay distinct from empty reads and never reveal row contents', async () => {
  const client = createClient('https://example.supabase.co', 'sb_publishable_example', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async () => Response.json({ code: '42501', details: 'sensitive text' }, { status: 403 }),
    },
  })
  await assert.rejects(reportStore(client).readReports('signed-in'), (err) => {
    assert.match(reportFailure(err), /denied read access/)
    assert.doesNotMatch(reportFailure(err), /sensitive text/)
    return true
  })
})

test('a reviewed complete row retains its timestamp without becoming a remote record', () => {
  const source = { id: 55, created_at: '2026-01-02T00:00:00+00:00', ...reportDetails(sampleBody()) }
  const report = reviewReport(JSON.stringify(source))
  assert.equal(report.created_at, '2026-01-02T00:00:00.000Z')
  assert.equal(report.id, 'preview')
  assert.equal(report.host, source.hostname)
  assert.equal(parseReport(dashboardRow({ ...source, hostname: null })).host, 'Report 55')
})
