import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  Building2,
  ChevronRight,
  Globe,
  LockKeyhole,
  LockKeyholeOpen,
  Monitor,
  Search,
  UserRound,
  Wifi,
  X,
} from 'lucide-react'
import { CopyButton, SearchField } from './ui'
import type { Network, Report } from './reports'

export function Device({ report, openRaw }: { report: Report; openRaw: () => void }) {
  return (
    <section className="card device">
      <div className="card-top">
        <h2>
          <Monitor />
          Device information
        </h2>
        <button type="button" className="text-link" onClick={openRaw}>
          View report <ChevronRight size={16} />
        </button>
      </div>
      <div className="device-main">
        <img src="/laptop.png" alt="" />
        <div>
          <h3>{report.host}</h3>
          <p>{report.model || 'Unknown model'}</p>
          <span className="windows">
            <i />
            Windows
          </span>
        </div>
      </div>
      <dl className="device-data">
        <div>
          <dt>
            <UserRound />
            User account
          </dt>
          <dd>{report.user || 'Unavailable'}</dd>
        </div>
        <div>
          <dt>
            <Globe />
            Public IP
          </dt>
          <dd>
            {report.ip || 'Unavailable'}
            {report.ip && <CopyButton value={report.ip} label="public IP" />}
          </dd>
        </div>
        <div>
          <dt>
            <Building2 />
            Internet provider
          </dt>
          <dd>{report.provider || 'Unavailable'}</dd>
        </div>
      </dl>
    </section>
  )
}

function Signal({ value }: { value?: number }) {
  if (value === undefined) return <>—</>
  const level = value >= 75 ? 4 : value >= 50 ? 3 : value >= 25 ? 2 : value > 0 ? 1 : 0
  return (
    <div className="signal">
      <span aria-hidden="true" className={'bars level-' + level}>
        {[1, 2, 3, 4].map((x) => (
          <i key={x} className={x <= level ? 'filled' : ''} />
        ))}
      </span>
      {value}%
    </div>
  )
}

function NetworkRow({ network: n }: { network: Network }) {
  const [show, toggle] = useState(false)
  const best = n.radios[0]
  const Lock = n.auth.toLowerCase() === 'open' ? LockKeyholeOpen : LockKeyhole
  return (
    <>
      <tr className={'network-row' + (show ? ' selected' : '')} onClick={() => toggle(!show)}>
        <td>
          <button aria-expanded={show} className="network-name">
            <Wifi size={17} />
            {n.ssid || 'Hidden network'}
          </button>
        </td>
        <td>
          <Signal value={best?.signal} />
        </td>
        <td className="security">
          <span>
            {n.auth && <Lock size={14} />}
            {n.auth || '—'}
          </span>
        </td>
        <td className="band">{best?.band || '—'}</td>
        <td className="row-chevron">
          <ChevronRight size={16} />
        </td>
      </tr>
      {show && (
        <tr className="details">
          <td colSpan={5}>
            <div className="radio-info">
              <p>
                Security <b>{n.auth || 'Unavailable'}</b> · Encryption{' '}
                <b>{n.encryption || 'Unavailable'}</b>
              </p>
              {n.radios.length === 0 && <p>No access point details</p>}
              {n.radios.map((r, i) => (
                <div key={i} className="radio">
                  <b>BSSID {r.bssid || '—'}</b>
                  <span>{r.type}</span>
                  <span>{r.band}</span>
                  <span>Channel {r.channel || '—'}</span>
                  <Signal value={r.signal} />
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

export function Networks({ networks }: { networks: Network[] }) {
  const [searching, search] = useState(false)
  const [q, setQ] = useState('')
  const [order, setOrder] = useState({ key: 'Signal', asc: false })
  const fields = ['Network name', 'Signal', 'Security', 'Band']
  const items = networks
    .map((n, i) => ({ n, i }))
    .filter(({ n }) =>
      [n.ssid, n.auth, n.radios[0]?.band].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
    )
  const sortValue = (n: Network) => {
    if (order.key === 'Network name') return n.ssid
    if (order.key === 'Security') return n.auth
    return n.radios[0]?.band || ''
  }
  items.sort(({ n: a }, { n: b }) => {
    const diff =
      order.key === 'Signal'
        ? (a.radios[0]?.signal ?? -1) - (b.radios[0]?.signal ?? -1)
        : sortValue(a).localeCompare(sortValue(b), undefined, { numeric: true })
    return diff * (order.asc ? 1 : -1)
  })
  return (
    <section className="card nearby">
      <div className="card-top">
        <h2>
          <Wifi />
          Nearby networks<span className="count">{networks.length}</span>
        </h2>
        <button
          className={'icon-button' + (searching ? ' on' : '')}
          aria-label={searching ? 'Close search' : 'Search nearby networks'}
          title={searching ? 'Close search' : 'Search nearby networks'}
          onClick={() => {
            search(!searching)
            setQ('')
          }}
        >
          {searching ? <X size={18} /> : <Search size={18} />}
        </button>
      </div>
      {searching && (
        <div className="search-panel">
          <SearchField label="Search nearby networks" value={q} setValue={setQ} />
        </div>
      )}
      <table className="network-table">
        <thead>
          <tr>
            {fields.map((field) => {
              const Sort = order.key === field ? (order.asc ? ArrowUp : ArrowDown) : ArrowUpDown
              return (
                <th
                  key={field}
                  className={field.toLowerCase()}
                  aria-sort={order.key !== field ? 'none' : order.asc ? 'ascending' : 'descending'}
                >
                  <button onClick={() => setOrder({ key: field, asc: order.key !== field || !order.asc })}>
                    {field}
                    <Sort size={13} />
                  </button>
                </th>
              )
            })}
            <th className="row-chevron" aria-label="Expand" />
          </tr>
        </thead>
        <tbody>
          {items.map(({ n, i }) => (
            <NetworkRow key={i} network={n} />
          ))}
        </tbody>
      </table>
      {!items.length && (
        <p className="no-results">
          {q ? 'No networks match this search.' : 'No nearby networks reported.'}
        </p>
      )}
    </section>
  )
}

export function Profiles({ report }: { report: Report }) {
  const [filter, setFilter] = useState(false)
  const [q, setQ] = useState('')
  const ssids = new Set(report.networks.map((n) => n.ssid))
  const names = report.profiles.filter((name) => name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <section className="card profiles">
      <div className="card-top">
        <h2>
          <Bookmark />
          Saved profiles<span className="count">{report.profiles.length}</span>
        </h2>
        <button
          className={'icon-button' + (filter ? ' on' : '')}
          aria-label={filter ? 'Close search' : 'Search saved profiles'}
          title={filter ? 'Close search' : 'Search saved profiles'}
          onClick={() => {
            setFilter(!filter)
            setQ('')
          }}
        >
          {filter ? <X size={18} /> : <Search size={18} />}
        </button>
      </div>
      {filter && (
        <div className="search-panel">
          <SearchField label="Search saved profiles" value={q} setValue={setQ} />
        </div>
      )}
      <div className="profile-list">
        {names.map((name) => (
          <div className="profile" key={name}>
            <span>
              <Wifi size={17} />
              {name}
            </span>
            {ssids.has(name) ? (
              <span className="detected">
                <i />
                In range
              </span>
            ) : (
              <span className="undetected">
                <i />
                Not detected
              </span>
            )}
          </div>
        ))}
        {!names.length && (
          <p className="no-results">
            {q ? 'No profiles match this search.' : 'No saved profiles reported.'}
          </p>
        )}
      </div>
    </section>
  )
}
