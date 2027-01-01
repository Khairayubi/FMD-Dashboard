import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { dashboardRow, type Row } from './reports.ts'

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

const table = 'lost_device_reports'
// PostgREST casts bigint before JSON serialization to avoid rounding large IDs.
const columns = 'id::text,created_at,hostname,username,model,ip,location,geo_loc,org,networks,profiles'
const pageSize = 100

export function reportFailure(reason: unknown) {
  const code = reason && typeof reason === 'object' && 'code' in reason ? reason.code : undefined
  switch (code) {
    case '42501':
      return 'Supabase denied read access to lost_device_reports (42501). The insert policy does not permit reads.'
    case 'PGRST301':
    case 'PGRST303':
      return 'Supabase could not verify your session. Sign out and sign back in.'
    case 'PGRST205':
    case '42P01':
    case 'PGRST204':
    case '42703':
      return 'Check the Supabase project and the eleven columns on lost_device_reports.'
    default:
      return 'Could not load reports. Check your connection and Supabase project settings.'
  }
}

export function reportStore(client: SupabaseClient | null) {
  return {
    async readReports(account?: string): Promise<Row[]> {
      if (!client) return localRows()
      if (!account) throw Error('Sign in to load reports.')
      const rows = new Map<string, Row>()
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await client
          .from(table)
          .select(columns)

          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, offset + pageSize - 1)
        if (error) throw error
        for (const record of data) {
          const row = dashboardRow(record)
          rows.set(row.id, row)
        }
        if (data.length < pageSize) return Array.from(rows.values())
      }
    },
    async saveDemo(body: string): Promise<Row> {
      if (client) throw Error('Demo storage is disabled when signed in.')
      const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), body }
      sessionStorage.setItem(localKey, JSON.stringify([row, ...localRows()]))
      return row
    },
    async removeDemo(id: string) {
      if (client) throw Error('The connected dashboard is read-only.')
      sessionStorage.setItem(localKey, JSON.stringify(localRows().filter((row) => row.id !== id)))
    },
  }
}

export const { readReports, saveDemo, removeDemo } = reportStore(db)
