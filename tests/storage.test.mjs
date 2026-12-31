import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { configure, reportStore } from '../src/storage.ts'
import { sampleBody } from '../src/demo.ts'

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
  const row = { id: crypto.randomUUID(), body: sampleBody(), created_at: new Date().toISOString() }
  const firstPage = Array.from({ length: 100 }, () => ({ ...row, id: crypto.randomUUID() }))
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
  const rows = await store.readReports()
  assert.equal(rows.length, 101)
  assert.deepEqual(rows.at(-1), row)
  assert.deepEqual(await store.postReport(row.body), row)
  await store.removeReport(row.id)
  assert.deepEqual(
    requests.map((r) => r.method),
    ['GET', 'GET', 'POST', 'DELETE'],
  )
  assert.ok(requests.every((r) => r.url.pathname === '/rest/v1/device_reports'))
  assert.equal(requests[0].url.searchParams.get('order'), 'created_at.desc,id.desc')
  assert.equal(requests[1].url.searchParams.get('offset'), '100')
  assert.deepEqual(JSON.parse(requests[2].body), { body: row.body })
  assert.equal(requests[3].url.searchParams.get('id'), 'eq.' + row.id)
})
