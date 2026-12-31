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

export function parseReport(row: Row): Report {
  if (new TextEncoder().encode(row.body).length > maxBytes) {
    throw new Error('The report is too large. Paste one report up to 128 KB.')
  }
  const lines = row.body.split(/\r?\n/).map((x) => x.trim())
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
  const [city, region = '', country = ''] = address.split(',').map((x) => x.trim())
  const networks =
    networkStart < 0
      ? []
      : parseNetworks(lines.slice(networkStart + 1, savedStart > networkStart ? savedStart : undefined))
  const profileNames =
    savedStart < 0
      ? []
      : lines
          .slice(savedStart + 1)
          .map((x) =>
            x.match(/^(?:(?:All User|Current User|Group Policy|User) )?Profile\s*:\s*(.+)$/i)?.[1].trim(),
          )
          .filter((name): name is string => !!name)
  return {
    ...row,
    host,
    user: field('user'),
    model: field('model'),
    ip,
    city,
    region,
    country,
    provider: org.join(' | '),
    coords: coordinates(field('loc')),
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
