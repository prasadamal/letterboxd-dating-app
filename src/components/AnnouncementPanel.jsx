import { useEffect, useRef, useState } from 'react'

// "Send a notification" on the admin page: the owner's own words, on his own phone first, then to everyone who allowed
// notifications. The server insists on the same order (server/services/announcementService.js).
const TITLE_MAX = 60
const BODY_MAX = 180
const ME = 'twotickets_admin_me'
/** When to ask whether Google accepted it, after a send. It usually knows within seconds. */
const ASK_AFTER_MS = [3000, 6000, 15000]

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`
const devices = ({ phones, browsers }) => [phones && count(phones, 'phone', 'phones'), browsers && count(browsers, 'browser', 'browsers')].filter(Boolean).join(' and ')
const same = (a, b) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()
const remembered = () => {
  try {
    return localStorage.getItem(ME) || ''
  } catch {
    return ''
  }
}

const KEY_MISSING = 'Google refused it, because Expo has no working Firebase key for TwoTickets. Add the key on expo.dev (docs/production/PUSH_NOTIFICATIONS.md, part 3), then send it to yourself again.'
const REASONS = {
  InvalidCredentials: KEY_MISSING,
  MismatchSenderId: KEY_MISSING,
  DeviceNotRegistered: 'TwoTickets was removed or its notifications were turned off.',
  WebPush410: 'Notifications were turned off in that browser.',
  WebPush404: 'Notifications were turned off in that browser.',
  RequestFailed: 'Expo didn’t answer in time, so it may or may not have arrived.',
  WebPushRequestFailed: 'The browser’s service didn’t answer in time, so it may or may not have arrived.'
}
const reasons = (errors) => [...new Set(Object.keys(errors).map((code) => REASONS[code] || `Reason given: ${code}.`))].join(' ')

/** What became of a send, in a sentence or two. */
export function outcome(sent) {
  if (sent.status === 'sending') return 'It stopped half way, so some people may not have it. It won’t be sent again.'
  const parts = []
  const taken = sent.receipts?.ok ?? 0
  const late = sent.receipts?.refused ?? 0
  const waiting = sent.receipts ? sent.receipts.waiting : sent.tickets
  const browsers = sent.accepted - sent.tickets
  if (taken) parts.push(`Google accepted it for ${count(taken, 'phone', 'phones')}.`)
  if (waiting) parts.push(`On its way to ${count(waiting, 'phone', 'phones')}.`)
  if (browsers > 0) parts.push(`Sent to ${count(browsers, 'browser', 'browsers')}.`)
  if (sent.refused + late) parts.push(`Not delivered to ${count(sent.refused + late, 'device', 'devices')}. ${reasons({ ...sent.errors, ...sent.receipts?.errors })}`)
  return parts.join(' ')
}

/** Between ten at night and eight in the morning in India, where most members are. */
export function lateInIndia(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(now))
  return hour >= 22 || hour < 8
}

export default function AnnouncementPanel({ adminRequest, adminKey }) {
  const [state, setState] = useState(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [me, setMe] = useState(remembered)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  // Two taps in the same moment: state alone would let the second through.
  const working = useRef(false)
  const timers = useRef([])

  async function load() {
    const data = await adminRequest(`/announcements${me ? `?me=${encodeURIComponent(me)}` : ''}`)
    setState(data)
    return data
  }
  useEffect(() => {
    if (adminKey) load().catch((err) => setError(err.message))
    return () => timers.current.forEach(clearTimeout)
  }, [adminKey])

  async function run(work) {
    if (working.current) return
    working.current = true
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err.message)
      setConfirming(false)
      await load().catch(() => undefined)
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  async function ask(id) {
    const { announcement } = await adminRequest(`/announcements/${id}/check`, { method: 'POST' })
    setResult((shown) => (shown?.id === id ? announcement : shown))
    setState((all) => all && { ...all, history: all.history.map((one) => (one.id === id ? announcement : one)) })
  }

  async function send(path, more) {
    timers.current.forEach(clearTimeout)
    setResult(null)
    const { announcement } = await adminRequest(path, { method: 'POST', body: JSON.stringify({ title, body, ...more }) })
    setResult(announcement)
    setConfirming(false)
    await load()
    if (announcement.canCheck) timers.current = ASK_AFTER_MS.map((ms) => setTimeout(() => ask(announcement.id).catch(() => undefined), ms))
    return announcement
  }

  const sendToMe = () => run(() => send('/announcements/test', { personId: me }))
  const sendToAll = () =>
    run(async () => {
      const sent = await send('/announcements/send', { people: state.people })
      if (sent.status === 'failed') return
      setTitle('')
      setBody('')
    })

  if (!state) return error ? <section className="admin-table card-panel"><h2>Send a notification</h2><p className="error-text">{error}</p></section> : null

  const written = title.trim() && body.trim()
  const theseWords = (one) => same(one.title, title) && same(one.body, body)
  const tried = written && state.history.find((one) => one.audience === 'test' && one.arrived && theseWords(one) && Date.now() - Date.parse(one.createdAt) < 86_400_000)
  const before = written && state.history.find((one) => one.audience === 'everyone' && one.status !== 'failed' && theseWords(one))
  const last = state.history.find((one) => one.audience === 'everyone' && one.status !== 'failed')
  const daysAgo = last ? Math.floor((Date.now() - Date.parse(last.createdAt)) / 86_400_000) : null
  const known = state.list.some((person) => person.id === me)

  return (
    <section className="admin-table card-panel announce" aria-busy={busy}>
      <h2>Send a notification</h2>
      <p className="hero-text">
        Your own message on people&apos;s phones. Keep it for news that matters: people turn notifications off when there are many.
      </p>
      {!state.ready && <p className="error-text">Not switched on yet: the database still needs its new table. You can write and look, but not send.</p>}

      <label className="announce-field">
        <span>Title <small>{title.length}/{TITLE_MAX}</small></span>
        <input value={title} maxLength={TITLE_MAX} onChange={(e) => { setTitle(e.target.value); setConfirming(false) }} placeholder="e.g. Film night this Friday" />
      </label>
      <label className="announce-field">
        <span>Message <small>{body.length}/{BODY_MAX}</small></span>
        <textarea rows={3} value={body} maxLength={BODY_MAX} onChange={(e) => { setBody(e.target.value); setConfirming(false) }} placeholder="One or two short sentences." />
      </label>

      <div className="announce-preview" aria-label="How it looks">
        <p className="hero-text">TwoTickets · now</p>
        <strong>{title.trim() || 'Title'}</strong>
        <p>{body.trim() || 'Message'}</p>
      </div>

      <h3>Who gets it</h3>
      <p>{state.people ? `${count(state.people, 'person', 'people')}, on ${devices(state)}.` : 'Nobody has notifications on yet.'}</p>
      {state.people > 0 && (
        <details>
          <summary>See who</summary>
          <ul className="announce-people">
            {state.list.map((person) => (
              <li key={person.id}><strong>{person.name}</strong> <span className="hero-text">{devices(person)}</span></li>
            ))}
            {state.people > state.list.length && <li className="hero-text">and {state.people - state.list.length} more</li>}
          </ul>
        </details>
      )}

      <h3>1. Send it to yourself</h3>
      <div className="action-row">
        <select
          aria-label="Which one is you?"
          value={known ? me : ''}
          onChange={(e) => {
            setMe(e.target.value)
            try { localStorage.setItem(ME, e.target.value) } catch { /* asked again next time */ }
          }}
        >
          <option value="" disabled>Which one is you?</option>
          {state.list.map((person) => <option key={person.id} value={person.id}>{person.name} ({devices(person)})</option>)}
        </select>
        <button className="primary-button" type="button" disabled={busy || !state.ready || !written || !known} onClick={sendToMe}>Send to me</button>
      </div>

      <h3>2. Send it to everyone</h3>
      {before ? (
        <p className="hero-text">These words went to everyone on {new Date(before.createdAt).toLocaleDateString()}. Change them to send again.</p>
      ) : !confirming ? (
        <>
          {!tried && <p className="hero-text">Opens once these exact words have reached your own phone.</p>}
          <div className="action-row">
            <button className="ghost-button" type="button" disabled={busy || !tried || !state.people} onClick={() => run(async () => { await load(); setConfirming(true) })}>
              Review and send
            </button>
          </div>
        </>
      ) : (
        <div className="announce-confirm" role="alertdialog" aria-label="Send to everyone?">
          <strong>Send this to {count(state.people, 'person', 'people')} now?</strong>
          <p>“{title.trim()}” {body.trim()}</p>
          <p className="hero-text">
            It can&apos;t be taken back.
            {lateInIndia() && ' It is between 10 at night and 8 in the morning in India, and phones ring now.'}
            {daysAgo !== null && daysAgo < 7 && ` The last one went out ${daysAgo ? count(daysAgo, 'day', 'days') + ' ago' : 'today'}.`}
          </p>
          <div className="action-row">
            <button className="primary-button" type="button" disabled={busy} onClick={sendToAll}>Send to {count(state.people, 'person', 'people')}</button>
            <button className="ghost-button" type="button" disabled={busy} onClick={() => setConfirming(false)}>Go back</button>
          </div>
        </div>
      )}

      {(busy || error || result) && (
        <p className={error ? 'error-text' : ''} role="status">
          {busy ? 'Sending…' : error || `${result.audience === 'test' ? 'To you' : 'To everyone'}: ${outcome(result)}`}
        </p>
      )}

      <h3>Sent before</h3>
      {!state.history.length && <p className="hero-text">Nothing yet.</p>}
      {state.history.map((one) => (
        <article key={one.id} className="announce-sent">
          <strong>{one.title}</strong>
          <p>{one.body}</p>
          <p className="hero-text">
            {new Date(one.createdAt).toLocaleString()} · {one.audience === 'test' ? 'Only to you' : `To ${count(one.people, 'person', 'people')}`}
          </p>
          <p className="hero-text">{outcome(one)}</p>
          {one.canCheck && (
            <button className="ghost-button" type="button" disabled={busy} onClick={() => run(() => ask(one.id))}>Ask Google again</button>
          )}
        </article>
      ))}
    </section>
  )
}
