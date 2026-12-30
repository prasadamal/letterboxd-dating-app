// Offline check of the film personality: is the name true for the person who gets it?
//
// Builds simulated film fans. Each has a home cinema or two (what they have mostly seen) and zero to three real
// leanings (a genre, a decade, a cinema, a franchise, a director, a star, art-house, underseen films...), some
// strong and some mild, and up to two things they don't like. They pick the two films they love most and the two they
// can't stand, then answer the real daily ten (half of them also rate films they look up) until they have liked or
// passed on N films, and get their personality from those answers alone. Then we look at what they are really like,
// over the whole catalog, which the personality never sees:
//   true        the name describes them: they like those films at least 1.5 times as much as the average fan does
//   wrong       it doesn't: 1.15 times or less (the rest is in between)
//   general     nobody special ("Genre Hopper" and the other names for a mixed taste)
//   missed      general, although they do have a strong leaning (at least twice, on 12% of what they like)
//   names       how many different names the fans got, and how many share the most common one
//   changes     how often the name changes from one day to the next
//
//   node server/scripts/evaluatePersonality.js [fans] [--names] [--wrong]     default: 1200 fans
import { coreCatalog } from '../movieCatalog.js'
import { enrichFilm } from '../lib/films/filmFeatures.js'
import { oddsByFilm, seenPrior, lovePrior } from '../lib/films/filmStats.js'
import { pickDailySet, seededRandom } from '../lib/films/dailyPicker.js'
import { readPersonality, describes, prepare } from '../lib/filmPersonality.js'
import { filmPersonality as v1, SIGNALS as V1_SIGNALS } from './lib/filmPersonalityV1.js'

const START_DAY = 20800
export const SIZES = [5, 10, 15, 30, 60]
const TRUE_LIFT = 1.5
const WRONG_LIFT = 1.15

const logistic = (x) => 1 / (1 + Math.exp(-x))
const logit = (p) => Math.log(p / (1 - p))
const pick = (list, rng) => list[Math.floor(rng() * list.length)]
function gaussian(rng) {
  return Math.sqrt(-2 * Math.log(Math.max(rng(), 1e-9))) * Math.cos(2 * Math.PI * rng())
}

// Everything a fan can lean towards: [name, films it covers]. Each covers at least five catalog films.
function leanings(films) {
  const out = new Map()
  const add = (kind, name, test) => {
    const ids = new Set(films.filter(test).map((f) => f.id))
    if (ids.size >= 5) out.set(`${kind}:${name}`, { kind, ids })
  }
  const values = (of) => [...new Set(films.flatMap(of).filter(Boolean))]
  for (const g of values((f) => [...f.genreSet])) add('genre', g, (f) => f.genreSet.has(g))
  for (const l of values((f) => [f.language])) if (l !== 'English') add('cinema', l, (f) => f.language === l)
  for (const d of values((f) => [f.decade])) if (d >= 1950 && d !== 2010) add('era', d, (f) => f.decade === d)
  for (const v of values((f) => [f.family])) add('family', v, (f) => f.family === v)
  for (const v of values((f) => [f.director])) add('director', v, (f) => f.director === v)
  for (const v of values((f) => f.stars)) add('star', v, (f) => f.stars.includes(v))
  add('style', 'art-house', (f) => f.arthouse)
  add('style', 'underseen', (f) => f.popularity <= 45 || f.tags.includes('underseen'))
  add('style', 'divisive', (f) => f.divisive)
  add('style', 'crowd', (f) => f.tags.includes('crowd'))
  add('style', 'long', (f) => f.runtime >= 165)
  return out
}

const HOMES = ['English', 'English', 'English', 'Hindi', 'Hindi', 'Hindi', 'Malayalam', 'Malayalam', 'Tamil', 'Telugu', 'Korean', 'Japanese', 'French', 'Spanish']
const KIND_WEIGHTS = ['genre', 'genre', 'genre', 'genre', 'genre', 'cinema', 'cinema', 'era', 'family', 'director', 'star', 'style', 'style']

function makeFan(seed, films, all) {
  const rng = seededRandom(seed)
  const homes = new Set([pick(HOMES, rng), ...(rng() < 0.5 ? [pick(HOMES, rng)] : [])])
  const byKind = new Map()
  for (const [name, l] of all) byKind.set(l.kind, [...(byKind.get(l.kind) || []), name])
  const loves = Array.from({ length: [0, 1, 1, 1, 2, 2, 3][Math.floor(rng() * 7)] }, () => ({ name: pick(byKind.get(pick(KIND_WEIGHTS, rng)), rng), strength: 0.8 + rng() * 1.6 }))
  const dislikes = Array.from({ length: Math.floor(rng() * 3) }, () => ({ name: pick(byKind.get('genre'), rng), strength: -(0.6 + rng() * 1.2) }))
  const generosity = gaussian(rng) * 0.6
  const reach = -0.7 + gaussian(rng) * 0.6 // how much they have seen; not everyone has seen everything famous
  const tastes = films.map((f) => {
    let t = 0
    for (const l of [...loves, ...dislikes]) if (all.get(l.name).ids.has(f.id)) t += l.strength
    const home = homes.has(f.language) ? 0.9 : f.language === 'English' ? -0.2 : -1.2
    // People go and see what they like, and like most of what they go and see.
    const pSeen = logistic(logit(seenPrior(f.popularity)) + reach + home + 1.3 * t)
    const pLove = logistic(logit(lovePrior(f)) + generosity + 1.2 * t + gaussian(rng) * 0.4)
    return { id: f.id, pSeen, pLove, likes: pSeen * pLove }
  })
  const total = tastes.reduce((s, t) => s + t.likes, 0)
  // Half of the fans only play the daily ten; the others also rate films they look up themselves, mostly favourites.
  const looksUp = rng() < 0.5
  // At sign-up they pick the two films they love most and the two they can't stand, of those they have seen.
  const seen = films.map((f, i) => ({ f, t: tastes[i] })).filter(({ t }) => rng() < t.pSeen)
  const value = seen.map(({ f, t }) => ({ id: f.id, v: logit(Math.min(0.999, Math.max(0.001, t.pLove))) + gaussian(rng), famous: (Number.isFinite(f.popularity) ? f.popularity : 50) * 0.03 }))
  const picks = {
    loved: [...value].sort((a, b) => b.v + b.famous - a.v - a.famous).slice(0, 2).map((x) => x.id),
    hated: [...value].sort((a, b) => a.v - a.famous - b.v + b.famous).slice(0, 2).map((x) => x.id)
  }
  return { rng, loves, looksUp, picks, tastes: new Map(tastes.map((t) => [t.id, t])), total }
}

const share = (fan, ids) => ids.reduce((s, id) => s + fan.tastes.get(id).likes, 0) / fan.total

export function evaluate({ fans: count = 1200, seed = 'persona', sizes = SIZES, versions = { v1: true, now: true } } = {}) {
  const films = coreCatalog.map(prepare)
  const rows = new Map(coreCatalog.map((f) => [f.id, f]))
  const all = leanings(films)
  const fans = Array.from({ length: count }, (_, i) => makeFan(`${seed}:${i}`, films, all))

  // The same sets of films for everyone, as in the app.
  const deck = coreCatalog.map(enrichFilm)
  const odds = oddsByFilm(deck, new Map())
  const history = []
  const days = []
  for (let d = START_DAY; d < START_DAY + 70; d += 1) {
    const ids = pickDailySet({ films: deck, odds, dayNumber: d, history }).films.map((x) => x.id)
    history.push({ dayNumber: d, ids })
    days.push(ids)
  }

  // The average fan, for "more than most": every fan's own share of likes, averaged. Remembered per set of films.
  const averages = new Map()
  const averageShare = (key, ids) => {
    if (!averages.has(key)) averages.set(key, fans.reduce((s, f) => s + share(f, ids), 0) / fans.length)
    return averages.get(key)
  }
  const liftOf = (fan, key, test) => {
    const ids = films.filter(test).map((f) => f.id)
    return { lift: share(fan, ids) / averageShare(key, ids), share: share(fan, ids) }
  }
  const strongest = (fan) => {
    let best = 0
    for (const [name, l] of all) {
      const s = share(fan, [...l.ids])
      if (s >= 0.12) best = Math.max(best, s / averageShare(`lean:${name}`, [...l.ids]))
    }
    return best
  }

  const v1Tests = {
    ...Object.fromEntries(V1_SIGNALS.map(([key, test]) => [key, () => test])),
    language: (v) => (f) => f.language === v,
    family: (v) => (f) => f.family === v,
    director: (v) => (f) => f.director === v,
    star: (v) => (f) => f.stars.includes(v),
    world: () => (f) => f.language !== 'English'
  }
  const engines = {
    v1: { run: (answers) => ({ personality: v1(answers), chips: [] }), claims: (p) => (p.key === 'eclectic' ? [] : [[`v1:${p.key}:${p.focus || ''}`, v1Tests[p.key](p.focus)]]) },
    now: { run: (answers, fan) => readPersonality(answers, { picks: { loved: fan.picks.loved.map((id) => rows.get(id)), hated: fan.picks.hated.map((id) => rows.get(id)) } }), claims: (p) => describes(p).map(([key, test]) => [`now:${key}`, test]) }
  }

  const report = {}
  for (const name of Object.keys(engines).filter((n) => versions[n])) {
    report[name] = {}
    for (const size of sizes) report[name][size] = { true: 0, wrong: 0, general: 0, missed: 0, fans: 0, chips: 0, chipsTrue: 0, chipsWrong: 0, names: new Map(), wrongNames: new Map() }
    report[name].changes = { days: 0, changed: 0 }
  }
  const judge = (fan, answers, size) => {
    for (const [name, engine] of Object.entries(engines)) {
      if (!report[name]) continue
      const r = report[name][size]
      const { personality: p, chips } = engine.run(answers, fan)
      if (!p.ready) continue
      for (const [key, test] of chips.flatMap((c) => engine.claims(c))) {
        const { lift } = liftOf(fan, key, test)
        r.chips += 1
        if (lift >= TRUE_LIFT) r.chipsTrue += 1
        else if (lift <= WRONG_LIFT) r.chipsWrong += 1
      }
      r.fans += 1
      r.names.set(p.name, (r.names.get(p.name) || 0) + 1)
      const claims = engine.claims(p)
      if (!claims.length) {
        r.general += 1
        if (strongest(fan) >= 2) r.missed += 1
        continue
      }
      const weakest = Math.min(...claims.map(([key, test]) => liftOf(fan, key, test).lift))
      if (weakest >= TRUE_LIFT) r.true += 1
      else if (weakest <= WRONG_LIFT) {
        r.wrong += 1
        r.wrongNames.set(p.name, (r.wrongNames.get(p.name) || 0) + 1)
      }
    }
  }
  // Films someone looks up: seen, and more likely the ones they like.
  const favourites = (fan, n) => {
    const out = []
    const list = [...fan.tastes.values()]
    for (let tries = 0; out.length < n && tries < 4000; tries += 1) {
      const t = pick(list, fan.rng)
      if (fan.rng() < t.likes ** 2) out.push(t.id)
    }
    return out
  }
  for (const fan of fans) {
    const answers = [] // everything they answered, in order: liked, passed on, or not seen
    const done = new Set()
    let opinions = 0
    const reached = new Set()
    const last = {}
    const answer = (id, seen, shown) => {
      const t = fan.tastes.get(id)
      if (!t || done.has(id)) return
      done.add(id)
      answers.push({ rating: !seen ? 'skip' : fan.rng() < t.pLove ? 'love' : 'hate', shown, ...rows.get(id) })
      if (!seen) return
      opinions += 1
      if (sizes.includes(opinions) && !reached.has(opinions)) {
        reached.add(opinions)
        judge(fan, answers, opinions)
      }
    }
    for (const ids of days) {
      for (const id of ids) answer(id, fan.rng() < fan.tastes.get(id).pSeen, true)
      if (fan.looksUp && fan.rng() < 0.4) for (const id of favourites(fan, 6)) answer(id, true, false)
      for (const [name, engine] of Object.entries(engines)) {
        if (!report[name] || opinions < 8 || opinions > 80) continue
        const now = engine.run(answers, fan).personality.name
        if (last[name]) {
          report[name].changes.days += 1
          if (now !== last[name]) report[name].changes.changed += 1
        }
        last[name] = now
      }
      if (opinions > Math.max(...sizes)) break
    }
  }
  return report
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const report = evaluate({ fans: Number(process.argv[2]) || 1200 })
  const pct = (n, d) => `${d ? Math.round((100 * n) / d) : 0}%`.padStart(4)
  for (const [name, r] of Object.entries(report)) {
    console.log(`\n${name === 'v1' ? 'Before (version 1)' : 'Now'}`)
    for (const size of SIZES) {
      const s = r[size]
      const named = s.fans - s.general
      if (!s.fans) {
        console.log(`  after ${String(size).padStart(2)} films: nothing to show yet`)
        continue
      }
      const [top, n] = [...s.names].sort((a, b) => b[1] - a[1])[0]
      console.log(
        `  after ${String(size).padStart(2)} films: of the names given, true ${pct(s.true, named)}, wrong ${pct(s.wrong, named)} | general ${pct(s.general, s.fans)}, missed ${pct(s.missed, s.fans)} | ${s.chips ? `traits ${pct(s.chips / s.fans, 1)} true ${pct(s.chipsTrue, s.chips)} wrong ${pct(s.chipsWrong, s.chips)} | ` : ''}${s.names.size} names, most common ${pct(n, s.fans)} (${top})`
      )
    }
    console.log(`  name changes from one day to the next: ${pct(r.changes.changed, r.changes.days)}`)
    if (process.argv.includes('--names')) for (const size of SIZES) console.log(`  names at ${size}:`, [...r[size].names].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([a, b]) => `${a} ${b}`).join(', '))
    if (process.argv.includes('--wrong')) console.log('  wrong at 15:', [...r[15].wrongNames].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([a, b]) => `${a} ${b}`).join(', '))
  }
}
