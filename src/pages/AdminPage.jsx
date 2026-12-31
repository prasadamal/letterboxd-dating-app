import { useEffect, useState } from 'react'
import AnnouncementPanel from '../components/AnnouncementPanel.jsx'
import InsightsPanel from '../components/InsightsPanel.jsx'
import ReviewPanel from '../components/ReviewPanel.jsx'

// Set when the page is built for ariyoo.app (vite.admin.config.js); on the server's own site the API is next to it.
const API = import.meta.env.VITE_ADMIN_API || '/api/v1'
// Earlier versions kept the key in the browser. It opens every report and chat, so it now lasts only until the page is
// closed; the browser's password manager can remember it.
const OLD_KEY_STORAGE = 'twotickets_admin_key'

export default function AdminPage() {
  const [adminKey, setAdminKey] = useState('')
  const [items, setItems] = useState([])
  const [verifications, setVerifications] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [platform, setPlatform] = useState(null)
  const [targets, setTargets] = useState({ male: '', female: '' })
  const [region, setRegion] = useState({ target: '', open: '', lookup: '', result: null })
  const [plusGrant, setPlusGrant] = useState({ userId: '', days: '30' })
  const [feedback, setFeedback] = useState([])
  const [feedbackStatus, setFeedbackStatus] = useState('new')
  // The key that last loaded successfully; the insights panel loads only for a working key, not on each keystroke.
  const [workingKey, setWorkingKey] = useState('')

  async function adminRequest(path, options = {}, key = adminKey) {
    const res = await fetch(`${API}/admin${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', 'x-admin-key': key, 'x-region': 'ap-south-1', ...(options.headers || {}) }
    })
    const data = await res.json().catch(() => ({}))
    if (res.status === 401) throw new Error('This key isn’t right. It is the ADMIN_API_KEY you saved in Supabase, Edge Functions, Secrets.')
    if (!res.ok) throw new Error(data.message || 'Request failed')
    return data
  }

  async function loadPlatform(key = adminKey) {
    const data = await adminRequest('/platform', {}, key)
    setPlatform(data.platform)
    setTargets({ male: String(data.platform.maleTarget), female: String(data.platform.femaleTarget) })
    setRegion((r) => ({ ...r, target: String(data.platform.countryTarget ?? 150), open: (data.platform.openCountries || []).join(', ') }))
  }

  async function lookupCountry() {
    setError('')
    try {
      const data = await adminRequest(`/platform/country?name=${encodeURIComponent(region.lookup)}`)
      setRegion((r) => ({ ...r, result: data.country }))
    } catch (err) {
      setError(err.message)
    }
  }

  async function grantPlus(days) {
    setError('')
    setNotice('')
    try {
      await adminRequest(`/users/${plusGrant.userId.trim()}/plus`, { method: 'PATCH', body: JSON.stringify({ days }) })
      setNotice(days ? `Plus given for ${days} days.` : 'Plus removed.')
    } catch (err) {
      setError(err.message)
    }
  }

  async function loadFeedback(key = adminKey, status = feedbackStatus) {
    const data = await adminRequest(`/feedback?status=${status}`, {}, key)
    setFeedback(data.items || [])
  }

  async function markFeedback(id, status) {
    setError('')
    try {
      await adminRequest(`/feedback/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      await loadFeedback()
    } catch (err) {
      setError(err.message)
    }
  }

  async function switchFeedback(status) {
    setFeedbackStatus(status)
    setError('')
    try {
      await loadFeedback(adminKey, status)
    } catch (err) {
      setError(err.message)
    }
  }

  async function updatePlatform(body, message) {
    setError('')
    setNotice('')
    try {
      const data = await adminRequest('/platform', { method: 'PATCH', body: JSON.stringify(body) })
      setPlatform(data.platform)
      setNotice(message)
    } catch (err) {
      setError(err.message)
    }
  }

  async function loadReview(key = adminKey) {
    const [queue, waiting] = await Promise.all([adminRequest('/moderation/queue?status=open', {}, key), adminRequest('/verifications', {}, key)])
    setItems(queue.items || [])
    setVerifications(waiting.people || [])
  }

  /** One change (or look) from the review lists. Returns the answer, or null after showing what went wrong. */
  async function review(method, path, body, done) {
    setError('')
    setNotice('')
    try {
      const data = await adminRequest(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }, workingKey)
      if (method !== 'GET') {
        await loadReview(workingKey)
        setNotice(done || '')
      }
      return data
    } catch (err) {
      setError(err.message)
      return null
    }
  }

  async function loadQueue(key = adminKey) {
    if (!key) return
    setError('')
    try {
      await loadReview(key)
      setWorkingKey(key)
      await loadPlatform(key)
      await loadFeedback(key)
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    localStorage.removeItem(OLD_KEY_STORAGE)
  }, [])

  return (
    <div className="admin-shell">
      <header className="admin-head">
        <h1>TwoTickets admin</h1>
        <p className="hero-text">Reports, the launch gate, numbers and feedback. Look at the reports several times a day.</p>
      </header>

      <form
        className="admin-key-row card-panel"
        onSubmit={(e) => {
          e.preventDefault()
          loadQueue()
        }}
      >
        {/* A name beside the key, so a password manager offers to keep it. */}
        <input type="text" name="username" autoComplete="username" value="TwoTickets admin" readOnly hidden />
        <input
          value={adminKey}
          onChange={(e) => setAdminKey(e.target.value)}
          placeholder="Admin key"
          aria-label="Admin key"
          type="password"
          name="password"
          autoComplete="current-password"
        />
        <button className="primary-button" type="submit">
          Open
        </button>
      </form>

      {/* Stays in sight: the buttons are further down the page. */}
      {(error || notice) && (
        <p className={error ? 'admin-note error-text' : 'admin-note'} role="status">
          {error || notice}
        </p>
      )}

      {/* First on the page: the app and the policies promise an answer within hours. */}
      {workingKey && <ReviewPanel items={items} people={verifications} act={review} />}

      {platform && (
        <section className="admin-table card-panel">
          <h2>Launch gate</h2>
          <p className="hero-text">
            {platform.maleCount}/{platform.maleTarget} men · {platform.femaleCount}/{platform.femaleTarget} women ·{' '}
            {platform.datingLaunched ? `Dating open since ${new Date(platform.datingLaunchedAt).toLocaleString()}` : 'Dating closed'}
          </p>
          {!platform.datingLaunched && (
            <p className="hero-text">
              {platform.closedByAdmin
                ? 'It stays closed until you open it here, however many people join.'
                : 'It opens by itself, without asking, once there are enough men and women (everywhere, or in one country).'}
            </p>
          )}
          <div className="action-row">
            <input
              value={targets.male}
              onChange={(e) => setTargets({ ...targets, male: e.target.value })}
              placeholder="Men target"
              inputMode="numeric"
            />
            <input
              value={targets.female}
              onChange={(e) => setTargets({ ...targets, female: e.target.value })}
              placeholder="Women target"
              inputMode="numeric"
            />
            <button
              className="ghost-button"
              type="button"
              onClick={() =>
                updatePlatform({ maleTarget: Number(targets.male), femaleTarget: Number(targets.female) }, 'Targets saved.')
              }
            >
              Save targets
            </button>
            {platform.datingLaunched ? (
              <button className="ghost-button" type="button" onClick={() => updatePlatform({ datingOpen: false }, 'Dating closed.')}>
                Close dating
              </button>
            ) : (
              <>
                {!platform.closedByAdmin && (
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() => updatePlatform({ datingOpen: false }, 'Dating stays closed until you open it here.')}
                  >
                    Keep it closed until I open it
                  </button>
                )}
                <button
                  className="ghost-button"
                  type="button"
                  onClick={() => {
                    if (window.confirm('Open dating for everyone now?')) updatePlatform({ datingOpen: true }, 'Dating opened.')
                  }}
                >
                  Open dating now
                </button>
              </>
            )}
          </div>

          <h2>Regional launch</h2>
          <p className="hero-text">
            {platform.closedByAdmin
              ? 'Countries no longer open by themselves. The ones listed below are open.'
              : 'A country opens by itself when it has this many men and women. Countries listed below are open now regardless.'}{' '}
            Before the global launch, people only meet others in their own country. Sign-up doesn&apos;t ask for a country, so
            this reaches only members who added theirs in Edit profile. &quot;Open dating now&quot; above is for everyone.
          </p>
          <div className="action-row">
            <input
              value={region.target}
              onChange={(e) => setRegion({ ...region, target: e.target.value })}
              placeholder="Per-country target"
              inputMode="numeric"
            />
            <input
              value={region.open}
              onChange={(e) => setRegion({ ...region, open: e.target.value })}
              placeholder="Open countries, comma separated"
            />
            <button
              className="ghost-button"
              type="button"
              onClick={() =>
                updatePlatform(
                  {
                    countryTarget: Number(region.target),
                    openCountries: region.open.split(',').map((c) => c.trim()).filter(Boolean)
                  },
                  'Regional launch saved.'
                )
              }
            >
              Save regions
            </button>
          </div>
          <div className="action-row">
            <input value={region.lookup} onChange={(e) => setRegion({ ...region, lookup: e.target.value })} placeholder="Check a country" />
            <button className="ghost-button" type="button" onClick={lookupCountry} disabled={!region.lookup.trim()}>
              Check
            </button>
            {region.result && (
              <span className="hero-text">
                {region.result.name}: {region.result.maleCount}/{region.result.target} men · {region.result.femaleCount}/
                {region.result.target} women · {region.result.open ? 'open' : 'closed'}
              </span>
            )}
          </div>

          <h2>TwoTickets Plus</h2>
          <div className="action-row">
            <input value={plusGrant.userId} onChange={(e) => setPlusGrant({ ...plusGrant, userId: e.target.value })} placeholder="User id" />
            <input
              value={plusGrant.days}
              onChange={(e) => setPlusGrant({ ...plusGrant, days: e.target.value })}
              placeholder="Days"
              inputMode="numeric"
            />
            <button className="ghost-button" type="button" disabled={!plusGrant.userId.trim()} onClick={() => grantPlus(Number(plusGrant.days))}>
              Give Plus
            </button>
            <button className="ghost-button" type="button" disabled={!plusGrant.userId.trim()} onClick={() => grantPlus(null)}>
              Remove Plus
            </button>
          </div>
        </section>
      )}

      {workingKey && <AnnouncementPanel key={workingKey} adminKey={workingKey} adminRequest={(path, options) => adminRequest(path, options, workingKey)} />}

      {workingKey && <InsightsPanel adminKey={workingKey} adminRequest={(path, options) => adminRequest(path, options, workingKey)} />}

      <section className="admin-table card-panel">
        <h2>Feedback inbox</h2>
        <div className="action-row">
          {['new', 'read', 'done'].map((status) => (
            <button
              key={status}
              className={status === feedbackStatus ? 'primary-button' : 'ghost-button'}
              type="button"
              onClick={() => switchFeedback(status)}
            >
              {status === 'new' ? 'New' : status === 'read' ? 'Read' : 'Done'}
            </button>
          ))}
        </div>
        {!feedback.length ? (
          <p className="hero-text">No {feedbackStatus} feedback.</p>
        ) : (
          feedback.map((item) => (
            <article key={item.id} className="admin-row">
              <div>
                <strong>
                  #{item.id} · {item.category}
                </strong>
                <p style={{ whiteSpace: 'pre-wrap' }}>{item.message}</p>
                <p className="hero-text">
                  {new Date(item.created_at).toLocaleString()}
                  {item.platform ? ` · ${item.platform}` : ''}
                  {item.app_version ? ` · v${item.app_version}` : ''}
                </p>
              </div>
              <div className="action-row">
                {item.status !== 'read' && (
                  <button className="ghost-button" type="button" onClick={() => markFeedback(item.id, 'read')}>
                    Mark read
                  </button>
                )}
                {item.status !== 'done' && (
                  <button className="primary-button" type="button" onClick={() => markFeedback(item.id, 'done')}>
                    Done
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  )
}
