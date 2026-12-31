import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Row } from './reports'

export function configure(url = '', key = '') {
  url = url.trim()
  key = key.trim()
  if (!url && !key) return { db: null, error: '' }
  try {
    const project = new URL(url)
    if (
      project.protocol !== 'https:' ||
      project.pathname !== '/' ||
      project.search ||
      project.hash ||
      project.username ||
      project.password ||
      !key.startsWith('sb_publishable_')
    )
      throw Error()
    return { db: createClient(project.origin, key), error: '' }
  } catch {
    return {
      db: null,
      error: 'Check the Supabase project URL and publishable key in .env.local, then restart the app.',
    }
  }
}

export const { db, error: configurationError } = configure(
  import.meta.env?.VITE_SUPABASE_URL,
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY,
)

export async function signIn(email: string, password: string) {
  if (!db) throw Error('Supabase is not configured.')
  const { error } = await db.auth.signInWithPassword({ email, password })
  if (error) throw error
}

export async function signOut() {
  if (!db) return
  const { error } = await db.auth.signOut({ scope: 'local' })
  if (error) throw error
}

const localKey = 'tracepoint:demo-imports'
function localRows(): Row[] {
  return JSON.parse(sessionStorage.getItem(localKey) ?? '[]')
}

const columns = 'id, created_at, body'
const pageSize = 100

export function reportStore(client: SupabaseClient | null) {
  return {
    async readReports(): Promise<Row[]> {
      if (!client) return localRows()
      const rows = new Map<string, Row>()
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await client
          .from('device_reports')
          .select(columns)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, offset + pageSize - 1)
        if (error) throw error
        for (const row of data) rows.set(row.id, row)
        if (data.length < pageSize) return Array.from(rows.values())
      }
    },
    async postReport(body: string): Promise<Row> {
      if (!client) {
        const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), body }
        sessionStorage.setItem(localKey, JSON.stringify([row, ...localRows()]))
        return row
      }
      const { data, error } = await client.from('device_reports').insert({ body }).select(columns).single()
      if (error) throw error
      return data
    },
    async removeReport(id: string) {
      if (!client) {
        sessionStorage.setItem(localKey, JSON.stringify(localRows().filter((row) => row.id !== id)))
        return
      }
      const { error } = await client.from('device_reports').delete().eq('id', id).select('id').single()
      if (error) throw error
    },
  }
}

export const { readReports, postReport, removeReport } = reportStore(db)

export type LiveStatus = 'connecting' | 'connected' | 'paused'
export function watchReports(account: string, refresh: () => void, status: (s: LiveStatus) => void) {
  if (!db) return
  const client = db
  let closed = false
  let timer: ReturnType<typeof setTimeout>
  function schedule() {
    if (closed) return
    clearTimeout(timer)
    timer = setTimeout(refresh, 300)
  }
  const channel = client
    .channel('tracepoint:' + account, { config: { private: true } })
    .on('broadcast', { event: 'changed' }, schedule)
    .subscribe((state) => {
      if (closed) return
      if (state === 'SUBSCRIBED') {
        status('connected')
        // Catch changes during initial loading and when the socket reconnects.
        schedule()
      } else status('paused')
    })
  return () => {
    closed = true
    clearTimeout(timer)
    void client.removeChannel(channel)
  }
}
