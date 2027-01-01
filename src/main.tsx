import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Database,
  Download,
  History,
  Laptop,
  LayoutGrid,
  LoaderCircle,
  Monitor,
  MonitorSmartphone,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import '@fontsource-variable/inter'
import type { User } from '@supabase/supabase-js'
import { db, configurationError, readReports, reportFailure } from './storage'
import { demoRows } from './demo'
import { dateLabel, latestByDevice, parseReport, place, relativeTime, type Report } from './reports'
import { Device, Networks, Profiles } from './details'
import { Location } from './location'
import { Account, download, ImportReport, Login, RawReport } from './forms'
import { Brand, SearchField } from './ui'
import './styles.css'

const pages = [
  { label: 'Overview', title: 'Device overview', icon: LayoutGrid },
  { label: 'Devices', title: 'Devices', icon: MonitorSmartphone },
  { label: 'Report history', title: 'Report history', icon: History },
]
type Dialog = 'account' | 'import' | Report | null

function DevicePicker({
  devices,
  current,
  select,
}: {
  devices: Report[]
  current: Report
  select: (r: Report) => void
}) {
  const [open, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function close(e: Event) {
      if (!ref.current?.contains(e.target as Node)) set(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
    }
  }, [])
  return (
    <div
      className="picker"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') set(false)
      }}
    >
      <button
        className="button"
        aria-expanded={open}
        aria-label={'Select device, ' + current.host}
        onClick={() => set(!open)}
      >
        <Laptop size={18} />
        <span>{current.host}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="choices">
          <p>Latest report by device</p>
          {devices.map((r) => (
            <button
              key={r.id}
              onClick={() => {
                select(r)
                set(false)
              }}
              className={current.id === r.id ? 'active' : ''}
            >
              <Laptop size={17} />
              <span>
                {r.host}
                <small>{r.model || 'Windows'}</small>
              </span>
              {current.id === r.id && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Directory({
  reports,
  devices,
  select,
}: {
  reports: Report[]
  devices: boolean
  select: (r: Report) => void
}) {
  const [query, setQuery] = useState('')
  const rows = reports.filter((r) =>
    [r.host, r.user, r.model, r.ip, place(r)].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <section className="card directory">
      <div className="directory-header">
        <h2>
          {devices ? <Monitor /> : <History />}
          {devices ? 'All devices' : 'All reports'}
          <span className="count">{rows.length}</span>
        </h2>
        <div className="search-field">
          <Search size={17} />
          <SearchField label="Search by device, location or IP" value={query} setValue={setQuery} />
        </div>
      </div>
      <div className="directory-row directory-labels">
        <span>Device</span>
        <span>Location</span>
        <span>Public IP</span>
        <span>{devices ? 'Last reported' : 'Report time'}</span>
        <span />
      </div>
      {rows.map((r) => (
        <button className="directory-row entry" key={r.id} onClick={() => select(r)}>
          <span className="host">
            <Laptop size={21} />
            <span>
              {r.host}
              <small>{r.model || 'Windows'}</small>
            </span>
          </span>
          <span>{place(r) || 'Unknown location'}</span>
          <span>{r.ip || '—'}</span>
          <span>{dateLabel(r.created_at)}</span>
          <ChevronRight size={18} />
        </button>
      ))}
      {!rows.length && <p className="no-results">No results for this search.</p>}
    </section>
  )
}

function Dashboard({ user }: { user?: User }) {
  const [sample] = useState(() => {
    if (db) return []
    try {
      const key = 'tracepoint:sample-time'
      const start = Number(sessionStorage.getItem(key)) || Date.now()
      sessionStorage.setItem(key, String(start))
      return demoRows(start)
    } catch {
      return demoRows(Date.now())
    }
  })
  const [loadedReports, setReports] = useState<Report[]>([])
  const [preview, setPreview] = useState<Report>()
  const reports = preview ? [preview] : loadedReports
  const [selected, setSelected] = useState<{ host: string } | { id: string } | null>(null)
  const [page, go] = useState(0)
  const [modal, show] = useState<Dialog>(null)
  const [now, tick] = useState(Date.now)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState('')
  const [note, setNote] = useState('')
  const versions = useRef(0)
  const current = selected
    ? (reports.find((r) =>
        'id' in selected ? r.id === selected.id : r.host.toLowerCase() === selected.host,
      ) ?? reports[0])
    : reports[0]
  const devices = latestByDevice(reports)
  const historical = current && !devices.includes(current)
  const initials = user ? user.email?.slice(0, 2).toUpperCase() || 'ME' : 'AM'
  async function refresh(manual = false) {
    const version = ++versions.current
    setLoading(true)
    setFailure('')
    try {
      const data = await readReports(user?.id)
      if (version !== versions.current) return
      const parsed: Report[] = []
      for (const row of [...data, ...sample]) {
        try {
          parsed.push(parseReport(row))
        } catch {
          setFailure('One or more saved reports could not be read. Check the report format.')
        }
      }
      parsed.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      setReports(parsed)
      if (manual) setNote('Reports refreshed')
    } catch (reason) {
      if (version !== versions.current) return
      setFailure(
        db
          ? reportFailure(reason)
          : 'Unable to read browser storage. Enable session storage and try again.',
      )
      setReports(db ? [] : sample.map(parseReport))
    } finally {
      if (version === versions.current) setLoading(false)
    }
  }
  const syncReports = useEffectEvent(() => {
    void refresh()
  })
  useEffect(() => {
    syncReports()
    const timer = setInterval(() => tick(Date.now()), 15000)
    return () => {
      clearInterval(timer)
      versions.current++
    }
  }, [user?.id])
  useEffect(() => {
    document.title = pages[page].title + ' · Tracepoint'
  }, [page])
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(''), 2400)
    return () => clearTimeout(timer)
  }, [note])
  function select(r: Report, pin = false) {
    setSelected(pin ? { id: r.id } : { host: r.host.toLowerCase() })
    go(0)
    window.scrollTo(0, 0)
  }
  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <button
            aria-label="Tracepoint home"
            className="brand-button"
            onClick={() => {
              setSelected(null)
              go(0)
            }}
          >
            <Brand />
          </button>
          <nav aria-label="Workspace">
            {pages.map(({ label, icon: Icon }, index) => (
              <button
                key={label}
                aria-current={page === index ? 'page' : undefined}
                onClick={() => go(index)}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </nav>
          <div className="account">
            <button className="connection" onClick={() => show('account')}>
              <Database size={15} />
              {db ? (
                'Supabase'
              ) : (
                <span>
                  Demo<span className="mode-word"> mode</span>
                </span>
              )}
            </button>
            <span className="divider" />
            <button
              className="icon-button"
              aria-label="Refresh reports"
              title="Refresh reports"
              disabled={loading || !!modal || !!preview}
              onClick={() => refresh(true)}
            >
              <RefreshCw size={18} className={loading ? 'spin' : ''} />
            </button>
            <button
              aria-label="Account and data settings"
              className="avatar-button"
              onClick={() => show('account')}
            >
              <span>{initials}</span>
              <ChevronDown size={15} />
            </button>
          </div>
        </div>
      </header>
      <main className="container workspace">
        {preview && (
          <div className="preview-banner">
            <span>
              <strong>Local preview</strong> · This report is only in this tab.
            </span>
            <button
              className="text-link"
              onClick={() => {
                setPreview(undefined)
                setSelected(null)
                go(0)
              }}
            >
              Close preview
            </button>
          </div>
        )}
        <div className="workspace-top">
          <div>
            <h1>{pages[page].title}</h1>
            {page === 0 && current && (
              <div className="subtitle">
                <Clock3 size={15} />
                {historical ? (
                  <button
                    className="text-link"
                    onClick={() =>
                      select(devices.find((r) => r.host.toLowerCase() === current.host.toLowerCase())!)
                    }
                  >
                    View latest report
                  </button>
                ) : (
                  <span>
                    {preview ? 'Preview' : 'Last reported ' + relativeTime(current.created_at, now)}
                  </span>
                )}
                <span className="dot">·</span>
                <time dateTime={current.created_at}>{dateLabel(current.created_at)}</time>
              </div>
            )}
            {page > 0 && (
              <div className="subtitle">
                {page === 1
                  ? 'The latest report for each Windows device.'
                  : 'Select a report to view its device, location and Wi-Fi details.'}
              </div>
            )}
          </div>
          <div className="actions">
            {page === 0 && current && (
              <>
                {!preview && <DevicePicker current={current} devices={devices} select={select} />}
                <button
                  className="button download"
                  title="Download report"
                  aria-label="Download report"
                  onClick={() => download(current)}
                >
                  <Download size={17} />
                </button>
              </>
            )}
            <button className="button primary" disabled={loading} onClick={() => show('import')}>
              <Plus size={18} />
              {db ? 'Preview report' : 'Add report'}
            </button>
          </div>
        </div>
        {failure && !preview && (
          <div className="error dashboard-error" role="alert">
            {failure}
            <button className="text-link" onClick={() => refresh()} disabled={loading}>
              Retry
            </button>
          </div>
        )}
        {!current ? (
          loading ? (
            <div className="loading">
              <LoaderCircle className="spin" />
              Loading reports…
            </div>
          ) : (
            (!failure || db) && (
              <div className="card empty">
                <Laptop size={44} />
                <h2>{db ? (failure ? 'Reports unavailable' : 'No reports visible') : 'No reports yet'}</h2>
                <p>
                  {db
                    ? failure
                      ? 'You can still preview one report locally.'
                      : 'Supabase returned no rows. An insert-only policy can hide existing reports from this dashboard.'
                    : 'Add a Windows report to see your device and its network details here.'}
                </p>
                <button className="button primary" onClick={() => show('import')}>
                  <Plus size={17} />
                  {db ? 'Open local preview' : 'Add your first report'}
                </button>
              </div>
            )
          )
        ) : page === 0 ? (
          <div className="overview" key={current.id}>
            <div className="top-cards">
              <Device report={current} openRaw={() => show(current)} />
              <Location report={current} />
            </div>
            <div className="bottom-cards">
              <Networks networks={current.networks} />
              <Profiles report={current} />
            </div>
          </div>
        ) : (
          <Directory
            key={page}
            devices={page === 1}
            reports={page === 1 ? devices : reports}
            select={(r) => select(r, page === 2)}
          />
        )}
      </main>
      {modal === 'account' && <Account close={() => show(null)} email={user?.email} />}
      {modal === 'import' && (
        <ImportReport
          close={() => show(null)}
          saved={(r) => {
            versions.current++
            setLoading(false)
            if (db) setPreview(r)
            else setReports((rows) => [r, ...rows.filter((row) => row.id !== r.id)])
            select(r)
            show(null)
            if (!db) setNote('Saved in this tab')
          }}
        />
      )}
      {modal && typeof modal === 'object' && (
        <RawReport
          close={() => show(null)}
          report={modal}
          removed={() => {
            versions.current++
            setLoading(false)
            setReports((rows) => rows.filter((r) => r.id !== modal.id))
            setSelected(null)
            show(null)
            setNote('Report deleted')
          }}
        />
      )}
      {note && (
        <div role="status" className="toast">
          <Check size={17} />
          {note}
        </div>
      )}
    </>
  )
}

function App() {
  const [user, setUser] = useState<User | null | undefined>(db ? undefined : null)
  useEffect(() => {
    if (!db) return
    const { data } = db.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  if (configurationError || (db && user === null)) return <Login />
  if (user === undefined)
    return (
      <div className="loading">
        <LoaderCircle className="spin" />
        Opening workspace…
      </div>
    )
  return <Dashboard key={user?.id ?? 'demo'} user={user ?? undefined} />
}

createRoot(document.getElementById('root')!).render(<App />)
