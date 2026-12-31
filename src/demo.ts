import type { Row } from './reports'

const networks = [
  ['Studio_5G', 96, '5 GHz', 36, 'WPA2-Personal'],
  ['HomeNet', 83, '2.4 GHz', 6, 'WPA2-Personal'],
  ['Bluebird-Guest', 71, '5 GHz', 149, 'WPA3-Personal'],
  ['Cafe_WiFi', 58, '2.4 GHz', 11, 'Open'],
  ['Office-02', 42, '5 GHz', 48, 'WPA2-Enterprise'],
  ['NETGEAR_76', 34, '2.4 GHz', 1, 'WPA2-Personal'],
  ['Library Guest', 23, '5 GHz', 44, 'Open'],
  ['CityLink', 16, '2.4 GHz', 3, 'WPA2-Personal'],
] as const

const devices = [
  [
    'LAPTOP-8F2K9A',
    'Alex',
    'Dell XPS 15 9530',
    '203.0.113.42',
    '37.7879,-122.4075',
    'Comcast Cable Communications, LLC',
  ],
  [
    'WORK-THINKPAD',
    'Sam',
    'Lenovo ThinkPad T14 Gen 4',
    '198.51.100.17',
    '37.7832,-122.4138',
    'AT&T Services, Inc.',
  ],
  [
    'SURFACE-PRO',
    'Jordan',
    'Microsoft Surface Pro 9',
    '192.0.2.81',
    '37.7927,-122.4031',
    'Sonic Telecom, LLC',
  ],
]
export function sampleBody(device = 0, offset = 0) {
  const [host, user, model, ip, location, provider] = devices[device]
  const wifi = networks
    .slice(device + offset)
    .map(([name, strength, band, channel, auth], i) =>
      [
        'SSID ' + (i + 1) + ' : ' + name,
        '    Network type            : Infrastructure',
        '    Authentication          : ' + auth,
        '    Encryption              : ' + (auth === 'Open' ? 'None' : 'CCMP'),
        '    BSSID 1                 : 02:00:00:ab:cd:0' + (i + device + offset),
        '         Signal             : ' + (strength - device * 3) + '%',
        '         Radio type         : ' + (band === '5 GHz' ? '802.11ax' : '802.11n'),
        '         Band               : ' + band,
        '         Channel            : ' + channel,
      ].join('\n'),
    )
    .join('\n\n')
  const profiles = ['Studio_5G', 'HomeNet', 'Office-Secure', 'iPhone Hotspot', 'Airport_Free_WiFi'].slice(
    device,
  )
  return [
    'LOST DEVICE REPORT',
    'HOST : ' + host,
    'USER : ' + host + '\\' + user,
    'MODEL: ' + model,
    'IP   : ' + ip + ' | San Francisco, California, US | ' + provider,
    'LOC  : ' + location,
    'NETWORKS:',
    'Interface name : Wi-Fi',
    wifi,
    'SAVED PROFILES:',
    'Profiles on interface Wi-Fi:',
    'User profiles',
    '-------------',
    ...profiles.map((name) => '    All User Profile     : ' + name),
  ].join('\n')
}

export function demoRows(now: number): Row[] {
  return [
    [0, 2, 0],
    [1, 52, 0],
    [0, 178, 1],
    [2, 1535, 0],
    [1, 1840, 2],
    [0, 2870, 2],
  ].map(([device, minutes, offset], i) => ({
    id: 'sample-' + i,
    created_at: new Date(now - minutes * 60000).toISOString(),
    body: sampleBody(device, offset),
  }))
}
