import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseReport, reviewReport, place, formatCoords, latestByDevice, maxBytes } from '../src/reports.ts'

test('manual review accepts old text and optional JSON details', () => {
  assert.equal(reviewReport(sampleBody()).host, 'LAPTOP-8F2K9A')
  const report = reviewReport(
    JSON.stringify({ hostname: 'PC', ip: '2001:db8::1', location: null, geo_loc: '0,0', org: 'A | B' }),
  )
  assert.equal(report.ip, '2001:db8::1')
  assert.deepEqual(report.coords, [0, 0])
  assert.equal(report.provider, 'A | B')
  assert.deepEqual(report.profiles, [])
})

test('manual JSON review rejects malformed data, metadata and embedded headers', () => {
  for (const bad of [
    '{',
    '[]',
    '{}',
    ...[
      { owner_id: 'test' },
      { created_at: 'today' },
      { networks: [] },
      { geo_loc: '0,181' },
      { username: 'user\nIP: bad' },
      { networks: 'SAVED PROFILES:\nother' },
      { location: 'place | org' },
    ].map((fields) => JSON.stringify({ hostname: 'PC', ...fields })),
  ])
    assert.throws(() => reviewReport(bad))
})
import { sampleBody, demoRows } from '../src/demo.ts'

const parse = (body) => parseReport({ id: 'x', created_at: new Date().toISOString(), body })

test('reads a Windows report with CRLF and network profile headings', () => {
  const r = parse(sampleBody().replaceAll('\n', '\r\n'))
  assert.equal(r.host, 'LAPTOP-8F2K9A')
  assert.equal(r.user, 'LAPTOP-8F2K9A\\Alex')
  assert.equal(r.model, 'Dell XPS 15 9530')
  assert.equal(r.provider, 'Comcast Cable Communications, LLC')
  assert.equal(place(r), 'San Francisco, California, United States')
  assert.equal(formatCoords(r.coords), '37.7879° N, 122.4075° W')
  assert.equal(r.networks.length, 8)
  assert.equal(r.profiles.length, 5)
  assert.equal(r.networks[0].radios[0].signal, 96)
  assert.equal(r.networks[0].radios[0].band, '5 GHz')
  assert.equal(r.networks[0].auth, 'WPA2-Personal')
  assert.equal(r.networks[0].encryption, 'CCMP')
})

test('keeps all radios, uses the strongest first, and preserves colons in values', () => {
  const report = parse(
    [
      'HOST : OFFICE',
      'IP   : 2001:db8::1 | Karachi, Sindh, PK | AS123 Example',
      'LOC  : 24.86, 67.01',
      'NETWORKS:',
      'SSID 1 : Café:Wifi',
      '    BSSID 1 : 02:00:00:00:01:02',
      '       Signal : 14%',
      '       Channel : 11',
      '    BSSID 2 : 02:00:00:00:02:01',
      '       Signal : 98%',
      '       Channel : 6',
      'SSID 2 : ',
      'SAVED PROFILES:',
      ' All User Profile : Café:Wifi',
      '    Current User Profile : Home',
      ' All User Profile : Café:Wifi',
    ].join('\n'),
  )
  assert.equal(report.ip, '2001:db8::1')
  assert.equal(place(report), 'Karachi, Sindh, Pakistan')
  assert.deepEqual(report.coords, [24.86, 67.01])
  assert.equal(report.networks[0].ssid, 'Café:Wifi')
  assert.equal(report.networks[1].ssid, '')
  assert.deepEqual(
    report.networks[0].radios.map((x) => x.channel),
    ['6', '11'],
  )
  assert.equal(report.networks[0].radios[1].bssid, '02:00:00:00:01:02')
  assert.deepEqual(report.profiles, ['Café:Wifi', 'Home'])
})

test('keeps the report usable without geolocation or Wi-Fi', () => {
  const report = parse(
    'LOST DEVICE REPORT\nHOST: PC\nUSER : .\\Demo\nIP :  | , ,  |  \nLOC :\nNETWORKS:\nNo interface\nSAVED PROFILES:\n',
  )
  assert.equal(report.coords, undefined)
  assert.equal(place(report), '')
  assert.deepEqual(report.networks, [])
  assert.deepEqual(report.profiles, [])
  for (const loc of [',', '80,', '-91,45', '0,200', 'north, west', '1,2,3']) {
    assert.equal(parse('HOST: PC\nLOC : ' + loc).coords, undefined)
  }
  assert.deepEqual(parse('HOST: PC\nLOC: 0,0').coords, [0, 0])
})

test('rejects scripts, empty input, concatenated reports and oversized bodies', () => {
  for (const bad of [
    '',
    'note',
    'HOST : $env:COMPUTERNAME\nMODEL: $cs',
    sampleBody() + '\n' + sampleBody(),
    'HOST: PC\nMODEL: ' + 'é'.repeat(maxBytes / 2),
  ]) {
    assert.throws(() => parse(bad))
  }
})

test('device list uses most recent case-insensitive host', () => {
  const rows = demoRows(Date.now()).map(parseReport)
  const devices = latestByDevice([...rows, { ...rows[0], host: rows[0].host.toLowerCase() }])
  assert.equal(devices.length, 3)
  assert.equal(devices[0].id, rows[0].id)
})
