import { useEffect, useRef, useState } from 'react'

// Product insights for the admin page: aggregates from GET /admin/insights (no names or message text).
const PERIODS = [7, 30, 90, 365]

function pct(value) {
  return value === null || value === undefined ? '–' : `${value}%`
}

function Table({ head, rows }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="insights-table">
        <thead>
          <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i}>{cells.map((c, j) => <td key={j}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function InsightsPanel({ adminRequest, adminKey }) {
  const [days, setDays] = useState(30)
  const [state, setState] = useState({ status: 'idle', insights: null, error: '' })
  // Only the newest request may show its result (switching periods quickly must not show an older answer).
  const latest = useRef(0)

  async function load(period = days) {
    const request = ++latest.current
    setState((s) => ({ ...s, status: 'loading', error: '' }))
    try {
      const data = await adminRequest(`/insights?days=${period}`)
      if (request === latest.current) setState({ status: 'ready', insights: data.insights, error: '' })
    } catch (err) {
      // Keep the last good numbers on screen, with the error above them.
      if (request === latest.current) setState((s) => ({ ...s, status: 'error', error: err.message }))
    }
  }

  useEffect(() => {
    if (adminKey) load(days)
    // A new key means another admin session: start from fresh numbers.
  }, [adminKey])

  function choose(period) {
    setDays(period)
    load(period)
  }

  const ins = state.insights
  const findings = ins ? [...ins.matching.findings, ...ins.daily.findings, ...ins.funnel.findings] : []

  return (
    <section className="admin-table card-panel">
      <h2>Insights</h2>
      <p className="hero-text">
        What people do, not what they say: counts and shares only, no names or message text. Demo and deleted accounts are left out.
      </p>
      <div className="action-row">
        {PERIODS.map((p) => (
          <button key={p} type="button" className={p === days ? 'primary-button' : 'ghost-button'} onClick={() => choose(p)}>
            {p === 365 ? 'Year' : `${p} days`}
          </button>
        ))}
        <button type="button" className="ghost-button" onClick={() => load(days)} disabled={state.status === 'loading'}>
          {state.status === 'loading' ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      {state.error && <p className="error-text">Could not load insights: {state.error}</p>}
      {!ins && state.status !== 'error' && <p className="hero-text">Loading insights…</p>}

      {ins && (
        <>
          <p className="hero-text">
            {ins.activity.members ?? 0} members · active today {ins.activity.active1Day ?? 0} · this week {ins.activity.active7Days ?? 0} · this
            month {ins.activity.active30Days ?? 0}
            {' · '}updated {new Date(ins.generatedAt).toLocaleString()}
          </p>

          <h3>What the numbers say</h3>
          <ul className="insights-findings">
            {findings.map((f) => <li key={f}>{f}</li>)}
          </ul>

          <h3>Matches by match score (all time)</h3>
          <p className="hero-text">Does a higher score lead to people talking? "Chatting" means both said hello; "real conversation" is 10+ messages from both.</p>
          {ins.matching.rows.length ? (
            <Table
              head={['Score', 'Matches', 'Someone said hello', 'Chatting', 'Real conversation', 'Blocked or reported']}
              rows={ins.matching.rows.map((r) => [r.band, r.matches, pct(r.helloSent), pct(r.bothHellos), pct(r.realConversations), pct(r.blockedOrReported)])}
            />
          ) : (
            <p className="hero-text">No matches yet.</p>
          )}

          <h3>Daily ten</h3>
          <p className="hero-text">
            {ins.daily.opened} opened · {pct(ins.daily.answeredAll)} answered all ten · average {ins.daily.averageAnswered ?? '–'} of 10
          </p>
          <div className="insights-bars" aria-label="How many films people answered after opening the daily ten">
            {ins.daily.histogram.map((h) => (
              <div key={h.answered} className="insights-bar-row">
                <span>{h.answered}</span>
                <div className="insights-bar" style={{ width: `${h.share || 0}%` }} />
                <span className="hero-text">{h.days} ({pct(h.share)})</span>
              </div>
            ))}
          </div>

          <h3>Films most people haven't seen</h3>
          <p className="hero-text">5+ answers. A high share means the film is too obscure for the daily ten, or its popularity estimate is too high.</p>
          {ins.unseenFilms.length ? (
            <Table
              head={['Film', 'Language', 'Popularity estimate', 'Answers', "Haven't seen"]}
              rows={ins.unseenFilms.map((f) => [`${f.title} (${f.year})`, f.language || '–', f.popularity, f.answers, pct(f.unseenShare)])}
            />
          ) : (
            <p className="hero-text">No film has 5 answers yet.</p>
          )}

          <h3>Searches that found nothing</h3>
          <p className="hero-text">
            {ins.searches.lookups} searches went to Wikidata · {ins.searches.foundNothing} found no film. These are films or spellings people expect.
          </p>
          {ins.searches.recentNothing.length > 0 && (
            <p className="hero-text">{ins.searches.recentNothing.map((s) => `“${s.term}”`).join(' · ')}</p>
          )}

          <h3>New members</h3>
          <Table head={['Step', 'People', 'Of signups']} rows={ins.funnel.steps.map((s) => [s.label, s.count, pct(s.share)])} />
          <p className="hero-text">
            Came back after their first week: {pct(ins.funnel.returnedAfter7Days)} (of {ins.funnel.joinedOver7DaysAgo} who joined over a week ago)
          </p>

          <h3>Safety</h3>
          <p className="hero-text">
            {ins.safety.reports} reports · {ins.safety.blocks} blocks
            {ins.safety.reportsByReason.length > 0 && ` · ${ins.safety.reportsByReason.map((r) => `${r.reason}: ${r.count}`).join(', ')}`}
          </p>
        </>
      )}
    </section>
  )
}
