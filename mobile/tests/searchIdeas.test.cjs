const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const mod = {}
const source = fs.readFileSync('lib/searchIdeas.ts', 'utf8')
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: mod, Set, Map })
const searchIdeas = (options) => JSON.parse(JSON.stringify(mod.searchIdeas(options)))

const film = (origin_language, ...genres) => ({ origin_language, genres })

test('what someone loves comes first, and the rest fills up; each word once', () => {
  const ideas = searchIdeas({ films: [film('Korean', 'Horror'), film('Korean', 'Horror'), film('Tamil', 'Comedy'), film('English', 'Crime')] })
  assert.deepEqual(ideas.slice(0, 5), ['Upcoming', 'Korean', 'Bong Joon-ho', 'Horror', 'Tamil'])
  assert.ok(ideas.includes('Comedy'))
  for (let day = 0; day < 60; day++) {
    for (const options of [{}, { abroad: true }, { films: [film('Klingon', 'Opera'), film(null), {}] }]) {
      const some = searchIdeas({ ...options, day })
      assert.equal(some.length, 10)
      assert.equal(new Set(some).size, 10, some.join())
      assert.ok(some.every(Boolean))
    }
  }
})

test('another cinema leads each day, and abroad the whole world comes first', () => {
  const leads = (abroad) => new Set(Array.from({ length: 5 }, (_, day) => searchIdeas({ day, abroad })[1]))
  assert.equal(leads(false).size, 5)
  assert.ok(leads(true).has('Korean') && !leads(true).has('Malayalam'))
})

test('logging a film leaves out what isn’t out yet', () => assert.ok(!searchIdeas({ coming: false }).includes('Upcoming')))

test('every word finds films: the server’s own search understands it, with its own list', async () => {
  const [{ buildPeopleIndex, matchComing, matchGenre, matchLanguage, matchPeople }, { everyFilm }, { wikidataFacts }, { filmFacts }] = await Promise.all(
    ['lib/filmSearch.js', 'movieCatalog.js', 'lib/films/filmFeatures.js', 'data/filmFacts.js'].map((file) => import(`../../server/${file}`))
  )
  const languages = new Set(everyFilm.map((f) => f.origin_language))
  const genres = new Set(everyFilm.flatMap((f) => f.genres))
  const people = buildPeopleIndex(
    Object.fromEntries(everyFilm.map((f) => [f.id, wikidataFacts(f)]).filter(([, facts]) => facts)),
    Object.fromEntries(everyFilm.map((f) => [f.id, filmFacts[`${f.title}|${f.year}`]]).filter(([, facts]) => facts))
  )
  const words = new Set()
  const every = [...languages].filter(Boolean).map((language) => ({ films: [film(language)] }))
  for (let day = 0; day < 60; day++) for (const options of [{}, { abroad: true }, ...every]) searchIdeas({ ...options, day }).forEach((word) => words.add(word))
  assert.ok(words.size > 50)
  for (const word of words) {
    const person = matchPeople(word, people)
    const found = matchComing(word, languages, 2027) || matchLanguage(word, languages) || matchGenre(word, genres) || (person.length === 1 && person[0].films.size > 1)
    assert.ok(found, `“${word}” finds nothing, or several people: ${person.map((p) => p.name).join(', ')}`)
  }
})
