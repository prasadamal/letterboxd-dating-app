// Product insights for /admin. The numbers come from the admin_insights database function (aggregates only:
// no names, emails or message text). This file adds shares and short plain-language findings.
import { supabase } from '../supabaseClient.js'

// Fewer cases than this and a share is shown but not used for a finding: too few to mean anything.
export const MIN_SAMPLE = 20

export function share(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : null
}

function n(value) {
  return Number(value) || 0
}

export function describeMatching(bands = []) {
  const rows = bands.map((b) => ({
    band: b.band,
    matches: n(b.matches),
    helloSent: share(n(b.helloSent), n(b.matches)),
    bothHellos: share(n(b.bothHellos), n(b.matches)),
    realConversations: share(n(b.realConversations), n(b.matches)),
    blockedOrReported: share(n(b.blockedOrReported), n(b.matches))
  }))
  const findings = []
  const sized = rows.filter((r) => r.matches >= MIN_SAMPLE)
  const total = rows.reduce((sum, r) => sum + r.matches, 0)
  if (sized.length < 2) {
    findings.push(`Not enough matches yet to judge the match score (${total} so far; needs ${MIN_SAMPLE}+ in at least two score bands).`)
  } else {
    // Rows arrive best band first.
    const top = sized[0]
    const bottom = sized[sized.length - 1]
    const gap = top.bothHellos - bottom.bothHellos
    if (gap >= 10) {
      findings.push(`The match score works: ${top.band} matches start chatting ${top.bothHellos}% of the time, ${bottom.band} matches ${bottom.bothHellos}%.`)
    } else if (gap <= -5) {
      findings.push(`The match score is upside down: ${bottom.band} matches chat more (${bottom.bothHellos}%) than ${top.band} matches (${top.bothHellos}%). The scoring needs a look.`)
    } else {
      findings.push(`The match score barely changes who chats (${top.band}: ${top.bothHellos}%, ${bottom.band}: ${bottom.bothHellos}%). Taste alone may not be what makes people talk.`)
    }
    const worst = [...sized].sort((a, b) => b.blockedOrReported - a.blockedOrReported)[0]
    if (worst.blockedOrReported >= 5) {
      findings.push(`${worst.blockedOrReported}% of ${worst.band} matches end in a block or report.`)
    }
    const quiet = sized.filter((r) => r.helloSent !== null && r.helloSent < 40)
    if (quiet.length) {
      findings.push(`In ${quiet.map((r) => r.band).join(', ')} matches, most people never say hello. The first message may feel too hard.`)
    }
  }
  return { rows, findings }
}

export function describeDaily(daily = {}) {
  const opened = n(daily.opened)
  const findings = []
  const histogram = (daily.histogram || []).map((h) => ({ answered: n(h.answered), days: n(h.days), share: share(n(h.days), opened) }))
  if (opened < MIN_SAMPLE) {
    findings.push(`Only ${opened} daily tens opened in this period; too few to judge.`)
  } else {
    const finished = share(n(daily.answeredAll), opened)
    findings.push(`${finished}% of opened daily tens are answered to the end (average ${daily.averageAnswered ?? 0} of 10).`)
    const stops = histogram.filter((h) => h.answered > 0 && h.answered < 10).sort((a, b) => b.days - a.days)[0]
    if (stops && stops.share >= 15) findings.push(`The most common place to stop is after ${stops.answered} films (${stops.share}% of opened days).`)
    if (share(n(daily.answeredNone), opened) >= 20) findings.push(`${share(n(daily.answeredNone), opened)}% open the daily ten and answer nothing.`)
  }
  return { opened, answeredAll: share(n(daily.answeredAll), opened), averageAnswered: daily.averageAnswered ?? null, histogram, findings }
}

export function describeFunnel(funnel = {}) {
  const signedUp = n(funnel.signedUp)
  const steps = [
    ['Signed up', n(funnel.signedUp)],
    ['Profile ready (80%+)', n(funnel.profileReady)],
    ['Rated 10+ films', n(funnel.rated10Films)],
    ['Turned dating on', n(funnel.datingOn)],
    ['Got a match', n(funnel.matched)],
    ['Sent a message', n(funnel.sentMessage)]
  ].map(([label, count]) => ({ label, count, share: share(count, signedUp) }))
  const returned = share(n(funnel.cameBackAfter7Days), n(funnel.joinedOver7DaysAgo))
  const findings = []
  if (signedUp < MIN_SAMPLE) {
    findings.push(`Only ${signedUp} people joined in this period; too few to judge the funnel.`)
  } else {
    let biggest = null
    for (let i = 1; i < steps.length; i++) {
      const lost = steps[i - 1].count - steps[i].count
      if (!biggest || lost > biggest.lost) biggest = { from: steps[i - 1].label, to: steps[i].label, lost }
    }
    if (biggest && biggest.lost > 0) findings.push(`Most people are lost between "${biggest.from}" and "${biggest.to}" (${biggest.lost} people).`)
  }
  if (returned !== null && n(funnel.joinedOver7DaysAgo) >= MIN_SAMPLE) findings.push(`${returned}% of people who joined over a week ago came back after their first week.`)
  return { steps, returnedAfter7Days: returned, joinedOver7DaysAgo: n(funnel.joinedOver7DaysAgo), findings }
}

export function describeInsights(raw = {}) {
  return {
    windowDays: raw.windowDays,
    generatedAt: raw.generatedAt,
    activity: raw.activity || {},
    matching: describeMatching(raw.matching),
    daily: describeDaily(raw.daily),
    unseenFilms: (raw.unseenFilms || []).map((f) => ({ ...f, unseenShare: Math.round(Number(f.unseenShare) * 100) })),
    searches: raw.searches || { lookups: 0, foundNothing: 0, recentNothing: [] },
    funnel: describeFunnel(raw.funnel),
    safety: raw.safety || { blocks: 0, reports: 0, reportsByReason: [] }
  }
}

export async function getInsights(days = 30) {
  const windowDays = Math.min(365, Math.max(1, Math.round(Number(days)) || 30))
  const { data, error } = await supabase.rpc('admin_insights', { window_days: windowDays })
  if (error) throw error
  return describeInsights(data)
}
