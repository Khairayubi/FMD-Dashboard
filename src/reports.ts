export type Row = {
  id: string
  created_at: string
  body: string
}

export type Radio = {
  bssid: string
  signal?: number
  channel: string
  band: string
  type: string
}

export type Network = {
  ssid: string
  auth: string
  encryption: string
  radios: Radio[]
}

export type Report = Row & {
  host: string
  user: string
  model: string
  ip: string
  city: string
  region: string
  country: string
  provider: string
  coords?: [number, number]
  networks: Network[]
  profiles: string[]
}

export const maxBytes = 128 * 1024

function parseNetworks(lines: string[]) {
  const networks: Network[] = []
  let current: Network | undefined
  let radio: Radio | undefined
  for (const line of lines) {
    const field = line.match(/^([^:]+?)\s*:\s*(.*)$/)
    if (!field) continue
    const key = field[1].toLowerCase().trim()
    const value = field[2].trim()
    if (/^ssid\s*\d*$/.test(key)) {
      current = { ssid: value, auth: '', encryption: '', radios: [] }
      networks.push(current)
      radio = undefined
    } else if (current) {
      if (key === 'authentication') current.auth = value
      if (key === 'encryption') current.encryption = value
      if (/^bssid\s*\d*$/.test(key)) {
        radio = { bssid: value, channel: '', band: '', type: '' }
        current.radios.push(radio)
      }
      if (!radio) continue
      if (key === 'signal' && /^\d{1,3}\s*%?$/.test(value)) {
        const signal = Number.parseInt(value, 10)
        if (signal <= 100) radio.signal = signal
      }
      if (key === 'channel') radio.channel = value
      if (key === 'band') radio.band = value
      if (key === 'radio type') radio.type = value
    }
  }
  for (const item of networks) {
    item.radios.sort((a, b) => (b.signal ?? -1) - (a.signal ?? -1))
  }
  return networks
}

function coordinates(loc: string): Report['coords'] {
  const parts = loc.split(',').map((x) => x.trim())
  if (parts.length !== 2 || parts.some((x) => !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(x))) return
  const [lat, lon] = parts.map(Number)
  if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return [lat, lon]
}

export const reportFields = [
  'hostname',
  'username',
  'model',
  'ip',
  'location',
  'geo_loc',
  'org',
  'networks',
  'profiles',
] as const
type Fields = Record<(typeof reportFields)[number], string>
export type StoredReport = { id: string | number; created_at: string } & {
  [K in keyof Fields]: string | null
}

// Keep the Windows text format for the existing viewer and downloads only.
function reportText(fields: Partial<Fields>) {
  const {
    hostname = '',
    username = '',
    model = '',
    ip = '',
    location = '',
    org = '',
    geo_loc = '',
    networks = '',
    profiles = '',
  } = fields
  return [
    'LOST DEVICE REPORT',
    'HOST : ' + hostname,
    'USER : ' + username,
    'MODEL: ' + model,
    'IP   : ' + [ip, location, org].join(' | '),
    'LOC  : ' + geo_loc,
    'NETWORKS:',
    networks,
    'SAVED PROFILES:',
    profiles,
  ].join('\n')
}

export function dashboardRow(record: StoredReport): Row {
  const fields: Partial<Fields> = {}
  for (const key of reportFields) {
    const text = record[key] ?? ''
    fields[key] = key === 'networks' || key === 'profiles' ? text : text.replace(/[\r\n]+/g, ' ')
  }
  if (!fields.hostname?.trim()) fields.hostname = 'Report ' + record.id
  return { id: String(record.id), created_at: record.created_at, body: reportText(fields) }
}

export function reviewReport(input: string): Report {
  const body = input.trim()
  const preview = { id: 'preview', created_at: '' }
  if (!body.startsWith('{') && !body.startsWith('[')) return parseReport({ ...preview, body })
  if (new TextEncoder().encode(body).length > maxBytes) throw Error('Paste one report up to 128 KB.')
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    throw Error('Invalid JSON. Check quotes, commas and escaped backslashes.')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw Error('Paste a single JSON object for one report.')
  }
  const fields: Record<string, string> = {}
  const allowed: readonly string[] = reportFields
  for (const [name, raw] of Object.entries(value)) {
    // Accept one complete table row, but never use pasted IDs for database operations.
    if (name === 'id' && (typeof raw === 'number' || typeof raw === 'string') && /^\d+$/.test(String(raw)))
      continue
    if (name === 'created_at') {
      if (typeof raw !== 'string' || !Number.isFinite(Date.parse(raw))) throw Error('Invalid report date.')
      preview.created_at = new Date(raw).toISOString()
      continue
    }
    if (!allowed.includes(name)) throw Error('Unexpected field “' + name + '”. Paste only report details.')
    if (raw === null) continue
    if (typeof raw !== 'string' || raw.includes('\0')) throw Error(name + ' must be text.')
    const text = raw.replace(/\r\n?/g, '\n').trim()
    if (name === 'networks' || name === 'profiles') {
      if (/^\s*(?:networks|saved profiles)\s*:\s*$/im.test(text)) {
        throw Error('Remove the NETWORKS and SAVED PROFILES headings from the JSON values.')
      }
    } else if (text.includes('\n') || (['ip', 'location'].includes(name) && text.includes('|'))) {
      throw Error('Check the separators in ' + name + '. Use a single line.')
    }
    fields[name] = text
  }
  if (!fields.hostname) throw Error('Enter a hostname for this report.')
  if (fields.geo_loc && !coordinates(fields.geo_loc))
    throw Error('Use latitude,longitude for geo_loc or leave it empty.')
  return parseReport({ ...preview, body: reportText(fields) })
}

export function reportDetails(body: string): Fields {
  if (new TextEncoder().encode(body).length > maxBytes) {
    throw new Error('The report is too large. Paste one report up to 128 KB.')
  }
  const raw = body.split(/\r?\n/)
  const lines = raw.map((x) => x.trim())
  const networkStart = lines.findIndex((x) => /^networks\s*:$/i.test(x))
  const savedStart = lines.findIndex((x) => /^saved profiles\s*:$/i.test(x))
  const head = lines.slice(0, Math.min(...[networkStart, savedStart, lines.length].filter((i) => i >= 0)))
  const field = (key: string) => {
    const match = new RegExp('^' + key + '\\s*:', 'i')
    return (
      head
        .find((x) => match.test(x))
        ?.replace(match, '')
        .trim() ?? ''
    )
  }
  const host = field('host')
  if (lines.filter((line) => /^host\s*:/i.test(line)).length > 1) {
    throw new Error('Paste only one report at a time.')
  }
  if (!host || host.includes('$') || !head.some((x) => /^(user|model|ip|loc)\s*:/i.test(x))) {
    throw new Error(
      'Paste a Windows report with a HOST line and device details. Use the message output, not the script.',
    )
  }
  const [ip, address = '', ...org] = field('ip')
    .split('|')
    .map((x) => x.trim())
  return {
    hostname: host,
    username: field('user'),
    model: field('model'),
    ip,
    location: address,
    geo_loc: field('loc'),
    org: org.join(' | '),
    networks:
      networkStart < 0
        ? ''
        : raw.slice(networkStart + 1, savedStart > networkStart ? savedStart : undefined).join('\n'),
    profiles: savedStart < 0 ? '' : raw.slice(savedStart + 1).join('\n'),
  }
}

export function parseReport(row: Row): Report {
  const fields = reportDetails(row.body)
  const [city, region = '', ...rest] = fields.location.split(',').map((x) => x.trim())
  const country = rest.join(', ')
  const networks = parseNetworks(fields.networks.split('\n').map((line) => line.trim()))
  const profileNames = fields.profiles
    .split('\n')
    .map((line) => line.trim())
    .map((x) =>
      x.match(/^(?:(?:All User|Current User|Group Policy|User) )?Profile\s*:\s*(.+)$/i)?.[1].trim(),
    )
    .filter((name): name is string => !!name)
  return {
    ...row,
    host: fields.hostname,
    user: fields.username,
    model: fields.model,
    ip: fields.ip,
    city,
    region,
    country,
    provider: fields.org,
    coords: coordinates(fields.geo_loc),
    networks,
    profiles: [...new Set(profileNames)],
  }
}

export function place(r: Report) {
  const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
  const country = /^[A-Za-z]{2}$/.test(r.country) ? regionNames.of(r.country.toUpperCase()) : r.country
  return [r.city, r.region, country].filter(Boolean).join(', ')
}

export function formatCoords([lat, lon]: [number, number]) {
  return (
    Math.abs(lat).toFixed(4) +
    '° ' +
    (lat < 0 ? 'S' : 'N') +
    ', ' +
    Math.abs(lon).toFixed(4) +
    '° ' +
    (lon < 0 ? 'W' : 'E')
  )
}

export function latestByDevice(reports: Report[]) {
  const seen = new Set<string>()
  return reports.filter((report) => {
    const name = report.host.toLowerCase()
    if (seen.has(name)) return false
    seen.add(name)
    return true
  })
}

export function dateLabel(value: string) {
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function relativeTime(value: string, now: number) {
  const min = Math.floor((now - new Date(value).getTime()) / 60000)
  if (min <= 0) return 'just now'
  if (min === 1) return '1 minute ago'
  if (min < 60) return min + ' minutes ago'
  if (min < 120) return '1 hour ago'
  if (min < 1440) return Math.floor(min / 60) + ' hours ago'
  if (min < 2880) return '1 day ago'
  return Math.floor(min / 1440) + ' days ago'
}
