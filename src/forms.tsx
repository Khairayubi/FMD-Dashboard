import { useState, type FormEvent } from 'react'
import { ArrowRight, Download, FileText, LogOut, Trash2 } from 'lucide-react'
import {
  db,
  configurationError,
  signIn,
  signOut,
  postReport,
  removeReport,
  type LiveStatus,
} from './storage'
import { parseReport, reviewReport, place, dateLabel, type Report } from './reports'
import { sampleBody } from './demo'
import sampleJson from '../examples/report.json?raw'
import { Brand, CopyButton, Modal } from './ui'

type Close = { close: () => void }

export function download(report: Report) {
  const url = URL.createObjectURL(new Blob([report.body], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download =
    report.host.replace(/[^a-z0-9_-]/gi, '_').slice(0, 64) +
    '-' +
    report.created_at.slice(0, 16).replace(':', '-') +
    '.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function Login() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await signIn(String(fields.get('email')).trim(), String(fields.get('password')))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <div className="card">
        <Brand />
        {configurationError ? (
          <p role="alert">{configurationError}</p>
        ) : (
          <form onSubmit={login}>
            <h1>Sign in</h1>
            <p>Use the email and password created for this dashboard.</p>
            <label>
              Email address
              <input name="email" type="email" autoComplete="username" required />
            </label>
            <label>
              Password
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <button disabled={busy} className="button primary">
              {busy ? 'Signing in…' : 'Sign in'}
              <ArrowRight size={16} />
            </button>
          </form>
        )}
      </div>
    </main>
  )
}

export function Account({ close, email, live }: Close & { email?: string; live: LiveStatus }) {
  const [error, setError] = useState('')
  return (
    <Modal title={db ? 'Your account' : 'Demo workspace'} close={close}>
      <div className="dialog-content">
        {db ? (
          <>
            <strong>{email}</strong>
            <p>Your reports are stored in Supabase. This workspace shows only your account’s reports.</p>
            <p role="status">
              {live === 'connected'
                ? 'Live updates are on.'
                : live === 'paused'
                  ? 'Live updates are paused. Use Refresh reports to check for changes.'
                  : 'Connecting to live updates…'}
            </p>
            <button
              className="button"
              onClick={async () => {
                try {
                  await signOut()
                } catch {
                  setError('Could not sign out. Check your connection and try again.')
                }
              }}
            >
              <LogOut size={16} />
              Sign out
            </button>
            {error && <p role="alert">{error}</p>}
          </>
        ) : (
          <>
            <p>
              You’re viewing fictional Windows reports. Reports you add here stay in this browser tab for
              the session.
            </p>
            <h3>Connect Supabase</h3>
            <ol>
              <li>
                Create a Supabase project and run <code>supabase/schema.sql</code> in the SQL Editor.
              </li>
              <li>Create a confirmed dashboard login in Authentication → Users.</li>
              <li>
                Fill in the project URL and publishable key in <code>.env.local</code>.
              </li>
              <li>Restart the app and sign in. Demo reports stay separate.</li>
            </ol>
            <p>See the project README for the full setup.</p>
          </>
        )}
      </div>
    </Modal>
  )
}

export function ImportReport({ close, saved }: Close & { saved: (report: Report) => void }) {
  const [body, setBody] = useState('')
  const [preview, review] = useState<Report>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  function validate() {
    try {
      review(reviewReport(body))
      setError('')
    } catch (err) {
      setError((err as Error).message)
    }
  }
  async function save() {
    if (!preview) return
    setBusy(true)
    setError('')
    try {
      saved(parseReport(await postReport(preview.body)))
    } catch {
      setBusy(false)
      setError(
        db
          ? 'Could not save the report. Check your connection, login and database setup.'
          : 'Browser storage is unavailable or full. Download any reports you need before clearing space.',
      )
    }
  }
  return (
    <Modal
      title={preview ? 'Review report' : 'Add report'}
      close={() => {
        if (!busy) close()
      }}
    >
      <div className="dialog-content">
        {!preview ? (
          <>
            <p>
              Paste a completed Windows report or one JSON object for a device you own or manage. Review it
              and remove sensitive details before saving.
            </p>
            <div className="field-label">
              <label htmlFor="payload">Report text or JSON</label>
              {!body && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    setBody(sampleJson)
                    setError('')
                  }}
                >
                  Use JSON sample
                </button>
              )}
              {!db && (
                <button
                  className="text-link"
                  onClick={() => {
                    setBody(sampleBody())
                    setError('')
                  }}
                >
                  Use sample
                </button>
              )}
            </div>
            <textarea
              id="payload"
              value={body}
              onChange={(e) => {
                setBody(e.target.value)
                setError('')
              }}
              spellCheck={false}
              placeholder={
                'LOST DEVICE REPORT\nHOST : …\nUSER : …\nMODEL: …\nIP   : …\nLOC  : …\nNETWORKS:\n…\nSAVED PROFILES:\n…'
              }
            />
          </>
        ) : (
          <>
            <h3>{preview.host}</h3>
            <dl className="preview">
              <div>
                <dt>Device</dt>
                <dd>{preview.model || 'Unavailable'}</dd>
              </div>
              <div>
                <dt>User</dt>
                <dd>{preview.user || 'Unavailable'}</dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>{place(preview) || preview.coords?.join(', ') || 'Unavailable'}</dd>
              </div>
              <div>
                <dt>Public IP</dt>
                <dd>{preview.ip || 'Unavailable'}</dd>
              </div>
              <div>
                <dt>Wi-Fi</dt>
                <dd>
                  {preview.networks.length} nearby · {preview.profiles.length} saved
                </dd>
              </div>
            </dl>
            <p>The full text will be saved with the current time. Remove any secrets before saving.</p>
          </>
        )}
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        <p className="hint">
          {db
            ? 'Reports are saved to your private Supabase workspace.'
            : 'Demo mode · Added reports stay in this tab for the session.'}
        </p>
      </div>
      <div className="dialog-actions">
        <button
          className="button"
          disabled={busy}
          onClick={() => {
            if (preview) {
              review(undefined)
              setError('')
            } else close()
          }}
        >
          {preview ? 'Back' : 'Cancel'}
        </button>
        <button
          className="button primary"
          disabled={busy || !body.trim()}
          onClick={preview ? save : validate}
        >
          {preview ? (busy ? 'Saving…' : 'Save report') : 'Review report'}
          <ArrowRight size={16} />
        </button>
      </div>
    </Modal>
  )
}

export function RawReport({ close, report, removed }: Close & { report: Report; removed: () => void }) {
  const [confirm, ask] = useState(false)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  async function erase() {
    setBusy(true)
    try {
      await removeReport(report.id)
      removed()
    } catch {
      setBusy(false)
      setError(true)
    }
  }
  return (
    <Modal
      title={confirm ? 'Delete report?' : 'Original report'}
      close={() => {
        if (!busy) close()
      }}
    >
      <div className="dialog-content">
        <div className="original-title">
          <FileText size={17} />
          <b>{report.host}</b>
          <CopyButton value={report.body} label="report" />
        </div>
        <p>{dateLabel(report.created_at)}</p>
        {confirm ? (
          <p>
            This permanently deletes the selected report from {db ? 'Supabase' : 'this tab'}. Other reports
            for the device will stay.
          </p>
        ) : (
          <pre>{report.body}</pre>
        )}
        {error && (
          <div role="alert" className="error">
            Could not delete the report. Refresh your reports and try again.
          </div>
        )}
      </div>
      <div className="dialog-actions">
        {confirm ? (
          <>
            <button disabled={busy} className="button" onClick={() => ask(false)}>
              Cancel
            </button>
            <button disabled={busy} className="button danger" onClick={erase}>
              Delete report
            </button>
          </>
        ) : (
          <>
            {!report.id.startsWith('sample-') && (
              <button className="button destructive" onClick={() => ask(true)}>
                <Trash2 size={16} />
                Delete
              </button>
            )}
            <button className="button primary" onClick={() => download(report)}>
              <Download size={16} />
              Download .txt
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
