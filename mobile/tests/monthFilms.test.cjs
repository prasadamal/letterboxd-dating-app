const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

// "My month in films" (lib/monthFilms.ts): what the picture of a month says.
const load = (name) => {
  const exports = {}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`lib/${name}.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, Date, Set, Map })
  return exports
}
const { monthStory, monthToShow, monthStoryText, ordinal } = load('monthFilms')
const { diaryRows, groupRowsByMonth } = load('diaryFormat')
const plain = (value) => JSON.parse(JSON.stringify(value))

const logged = (id, watchedOn, stars = null, title = `Film ${id}`) => ({ id: `d${id}`, watchedOn, stars, note: null, rewatch: false, loggedAt: '', film: { id, title } })
/** Rated on the phone, around noon on its own calendar. */
const rated = (id, y, m, d, rating = 'love', title = `Film ${id}`) => ({ rating, ratedAt: new Date(y, m - 1, d, 12).toISOString(), film: { id, title } })
const rows = (entries, ratings) => diaryRows(entries, ratings)
const NEW_YEARS_EVE = new Date(2026, 11, 31, 20)

test('the picture counts the films the diary shows under that month', () => {
  const list = rows([logged(1, '2026-12-05', 8), logged(2, '2026-11-30', 10)], [...Array.from({ length: 6 }, (_, i) => rated(10 + i, 2026, 12, 7 + (i % 2), i ? 'meh' : 'love')), rated(20, 2025, 12, 5)])
  const story = plain(monthStory(list, '2026-12', NEW_YEARS_EVE))
  const heading = groupRowsByMonth(list).find((group) => group.key === '2026-12')
  assert.equal(story.films, heading.rows.length)
  assert.deepEqual([story.name, story.line, story.films, story.daysOn, story.loved, story.few], ['December', 'my month in films', 7, 3, 2, null])
  assert.deepEqual(story.days.filter((d) => d.on).map((d) => d.day), [5, 7, 8])
  assert.equal(story.days.length, 31)
  assert.equal(story.blanks, 1, '1 December 2026 is a Tuesday, and the week starts on Monday')
})

test('every month starts under its own weekday', () => {
  const at = (key) => plain(monthStory(rows([logged(1, `${key}-10`)], []), key, NEW_YEARS_EVE))
  assert.deepEqual([at('2026-06').blanks, at('2026-06').days.length], [0, 30], 'a Monday')
  assert.deepEqual([at('2026-02').blanks, at('2026-02').days.length], [6, 28], 'a Sunday')
  assert.deepEqual([at('2024-02').blanks, at('2024-02').days.length], [3, 29], 'a leap year')
})

test('days that are still to come are marked, in the running month only', () => {
  const list = rows([logged(1, '2026-12-05'), logged(2, '2026-11-05')], [])
  const ahead = (key, today) => plain(monthStory(list, key, today)).days.filter((d) => d.ahead).map((d) => d.day)
  assert.deepEqual(ahead('2026-12', new Date(2026, 11, 28)), [29, 30, 31])
  assert.deepEqual(ahead('2026-11', new Date(2026, 11, 28)), [])
  assert.deepEqual(ahead('2026-12', NEW_YEARS_EVE), [])
})

test('the film of the month: most stars, then an all-time favourite, then the newest liked one, each once', () => {
  const list = rows(
    [logged(1, '2026-12-02', 9, 'Kumbalangi Nights (2019)'), logged(1, '2026-12-20', 9, 'Kumbalangi Nights (2019)'), logged(2, '2026-12-12', 10, 'Drishyam 3'), logged(3, '2026-12-30', 6)],
    [rated(4, 2026, 12, 29), rated(5, 2026, 12, 3), rated(6, 2026, 12, 31, 'hate'), rated(7, 2026, 12, 31, 'meh')]
  )
  const { best } = plain(monthStory(list, '2026-12', NEW_YEARS_EVE, [5, 6]))
  assert.deepEqual(best, [
    { id: 2, title: 'Drishyam 3', when: 'on Saturday the 12th', stub: '5 STARS' },
    { id: 1, title: 'Kumbalangi Nights', when: 'on Sunday the 20th', stub: '4.5 STARS' },
    { id: 5, title: 'Film 5', when: 'on Thursday the 3rd', stub: 'LOVED' },
    { id: 4, title: 'Film 4', when: 'on Tuesday the 29th', stub: 'LOVED' }
  ])
  const none = plain(monthStory(rows([], [1, 2, 3, 4, 5].map((id) => rated(id, 2026, 12, id, 'hate'))), '2026-12', NEW_YEARS_EVE, [1]))
  assert.deepEqual(none.best, [], 'a film nobody liked is never the film of the month')
})

test('a quiet month names its few films, first to last', () => {
  const list = rows([], [rated(1, 2026, 11, 3), rated(2, 2026, 11, 9), rated(3, 2026, 11, 20, 'hate')])
  const story = plain(monthStory(list, '2026-11', NEW_YEARS_EVE))
  assert.deepEqual([story.line, story.loved, story.few.map((f) => [f.id, f.loved])], ['three films', 2, [[1, true], [2, true], [3, false]]])
  const line = (...ratings) => monthStory(rows([], ratings), '2026-11', NEW_YEARS_EVE).line
  assert.equal(line(rated(1, 2026, 11, 3)), 'one film, a good one')
  assert.equal(line(rated(1, 2026, 11, 3, 'meh')), 'one film')
  assert.equal(line(rated(1, 2026, 11, 3), rated(2, 2026, 11, 3)), 'two films, all good')
  assert.equal(monthStory(rows([], [1, 2, 3, 4, 5].map((id) => rated(id, 2026, 11, id))), '2026-11', NEW_YEARS_EVE).few, null)
})

test('an earlier year is named, and a month without films has no picture', () => {
  const list = rows([1, 2, 3, 4, 5].map((id) => logged(id, `2024-05-0${id}`)), [])
  assert.equal(monthStory(list, '2024-05', NEW_YEARS_EVE).line, 'my month in films, 2024')
  assert.equal(monthStory(list, '2024-06', NEW_YEARS_EVE), null)
  assert.equal(monthToShow([], NEW_YEARS_EVE), null)
})

test('in the first week the last month is shown, then the new one', () => {
  const list = rows([logged(1, '2026-12-24'), logged(2, '2027-01-02'), logged(3, '2026-08-01')], [])
  assert.equal(monthToShow(list, new Date(2027, 0, 1)), '2026-12')
  assert.equal(monthToShow(list, new Date(2027, 0, 7)), '2026-12')
  assert.equal(monthToShow(list, new Date(2027, 0, 8)), '2027-01')
  assert.equal(monthToShow(list, new Date(2026, 11, 31)), '2026-12')
  assert.equal(monthToShow(list, new Date(2027, 2, 20)), '2027-01', 'nothing this month: the newest one there is')
  assert.equal(monthToShow(rows([logged(1, '2027-01-02')], []), new Date(2027, 0, 3)), '2027-01', 'nothing last month')
})

test('the text that goes out where a picture can’t be shared', () => {
  const story = monthStory(rows([logged(2, '2026-12-12', 10, 'Drishyam 3')], []), '2026-12', NEW_YEARS_EVE)
  assert.equal(monthStoryText(story, story.best[0], 'https://ariyoo.app/twotickets'), 'My December in films: 1 film on 1 day.\nFilm of the month: Drishyam 3.\nYours? https://ariyoo.app/twotickets')
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 30, 31].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th', '31st'])
})
