import test from 'node:test'
import assert from 'node:assert/strict'
import { displayStreak, nextStreak } from '../lib/streaks.js'

test('first play starts a streak; next day extends it; a long gap restarts it', () => {
  assert.deepEqual(nextStreak({}, '2026-10-05'), { current: 1, best: 1, lastDay: '2026-10-05', freezeDay: null, saved: null })
  assert.deepEqual(nextStreak({ current: 4, best: 4, lastDay: '2026-10-04' }, '2026-10-05'), { current: 5, best: 5, lastDay: '2026-10-05', freezeDay: null, saved: null })
  assert.deepEqual(nextStreak({ current: 9, best: 12, lastDay: '2026-10-01' }, '2026-10-05'), { current: 1, best: 12, lastDay: '2026-10-05', freezeDay: null, saved: null })
})

test('playing twice on the same day changes nothing', () => {
  assert.equal(nextStreak({ current: 3, best: 3, lastDay: '2026-10-05' }, '2026-10-05'), null)
})

test('streaks cross month and year boundaries', () => {
  assert.equal(nextStreak({ current: 2, best: 2, lastDay: '2026-12-31' }, '2027-01-01').current, 3)
})

test('one missed day a week is forgiven; a second miss within the week is not', () => {
  // Played Mon 5th, missed Tue 6th, played Wed 7th: the freeze covers Tuesday.
  const saved = nextStreak({ current: 6, best: 6, lastDay: '2026-10-05' }, '2026-10-07')
  assert.deepEqual(saved, { current: 7, best: 7, lastDay: '2026-10-07', freezeDay: '2026-10-06', saved: '2026-10-06' })
  // Missed Thu 8th too: only two days after the last freeze, so the streak restarts.
  const again = nextStreak({ current: 7, best: 7, lastDay: '2026-10-07', freezeDay: '2026-10-06' }, '2026-10-09')
  assert.equal(again.current, 1)
  assert.equal(again.saved, null)
  // A week after the last freeze it's back.
  assert.equal(nextStreak({ current: 10, best: 10, lastDay: '2026-10-12', freezeDay: '2026-10-06' }, '2026-10-14').current, 11)
  // Two missed days in a row are never covered.
  assert.equal(nextStreak({ current: 6, best: 6, lastDay: '2026-10-05' }, '2026-10-08').current, 1)
})

test('display: a lapsed streak shows 0 but keeps the best; a coverable miss keeps it alive until today ends', () => {
  const ready = { ready: true, pending: false, usedOn: null }
  assert.deepEqual(displayStreak({ current: 6, best: 8, lastDay: '2026-10-04' }, '2026-10-05'), { current: 6, best: 8, playedToday: false, freeze: ready })
  assert.deepEqual(displayStreak({ current: 1, best: 8, lastDay: '2026-10-05' }, '2026-10-05'), { current: 1, best: 8, playedToday: true, freeze: ready })
  assert.deepEqual(displayStreak({ current: 6, best: 8, lastDay: '2026-10-02' }, '2026-10-05'), { current: 0, best: 8, playedToday: false, freeze: ready })
  // Missed yesterday, freeze available: still alive, and playing today uses it.
  assert.deepEqual(displayStreak({ current: 6, best: 8, lastDay: '2026-10-03' }, '2026-10-05'), { current: 6, best: 8, playedToday: false, freeze: { ready: false, pending: true, usedOn: null } })
  // Missed yesterday, freeze used three days ago: gone.
  assert.equal(displayStreak({ current: 6, best: 8, lastDay: '2026-10-03', freezeDay: '2026-10-01' }, '2026-10-05').current, 0)
  // After a save: shown as used, and not ready again until a week after the covered day.
  assert.deepEqual(displayStreak({ current: 7, best: 8, lastDay: '2026-10-07', freezeDay: '2026-10-06' }, '2026-10-07').freeze, { ready: false, pending: false, usedOn: '2026-10-06' })
  assert.equal(displayStreak({ current: 12, best: 12, lastDay: '2026-10-12', freezeDay: '2026-10-06' }, '2026-10-12').freeze.ready, true, 'a miss on the 13th would be covered')
})
