const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exported = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/safeLink.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exported, decodeURIComponent })
const { safeSystemPath, withoutWebsite } = exported
test('links the app can read open their screen, unchanged', () => {
  for (const link of ['/c/AbC123', 'twotickets://c/AbC123?from=story', '/film/42?title=Caf%C3%A9+Society', '/u/100%25', '/'])
    assert.equal(safeSystemPath(link), link)
})
test('broken or endless links open the first screen instead of an error', () => {
  for (const link of ['/c/%E0%A4%A', 'twotickets://c/%', '/film/1?title=100%', '/c/a#%zz', '', '/c/' + 'a'.repeat(3000)]) assert.equal(safeSystemPath(link), '/')
})

test('a shared web link opens the same screen in the app', () => {
  const web = 'https://ariyoo.app/twotickets'
  for (const [link, screen] of [
    [`${web}/top10/?with=abc_-1&also=x`, '/top10/?with=abc_-1&also=x'],
    [`${web}/card/?code=AbC123`, '/card/?code=AbC123'],
    [`${web}/c/?code=AbC123#top`, '/c/?code=AbC123#top'],
    [web, '/'],
    [`${web}/`, '/'],
    [`${web}?from=story`, '/?from=story'],
    ['https://www.ariyoo.app/twotickets/c/?code=1', '/c/?code=1']
  ]) assert.equal(withoutWebsite(link), screen)
  for (const link of ['/c/AbC123', 'twotickets:///home', `${web}-admin/`, 'https://ariyoo.app/wayfare/', 'https://evil.test/ariyoo.app/twotickets/c/']) assert.equal(withoutWebsite(link), link)
})

test('Android hands over what people share, and never the page where Google\u2019s answer arrives', () => {
  const [filter, ...more] = require('../app.json').expo.android.intentFilters
  assert.deepEqual(more, [])
  assert.deepEqual([filter.action, filter.autoVerify, [...filter.category].sort()], ['VIEW', true, ['BROWSABLE', 'DEFAULT']])
  for (const d of filter.data) assert.deepEqual([d.scheme, d.host], ['https', 'ariyoo.app'])
  const opens = (address) => filter.data.some((d) => address === d.path || (d.pathPrefix && address.startsWith(d.pathPrefix)))
  for (const address of ['/twotickets', '/twotickets/', '/twotickets/top10/', '/twotickets/card/', '/twotickets/c/', '/twotickets/list/']) assert.ok(opens(address), address)
  for (const address of ['/twotickets/google-callback.html', '/twotickets/settings', '/twotickets-admin/', '/legal/twotickets/terms/', '/', '/wayfare/']) assert.ok(!opens(address), address)
  // What the app and the server share is among them.
  const shared = ['lib/topTen/link.ts', 'app/top10/index.tsx', 'app/(tabs)/profile.tsx', 'app/c/[code].tsx', '../server/services/challengeService.js', '../server/services/filmListsService.js'].map((f) => fs.readFileSync(f, 'utf8')).join('\n')
  const ends = [...shared.matchAll(/\$\{(?:WEB_URL|base)\}(\/[a-z0-9/]+)/g)].map((m) => `/twotickets${m[1]}`)
  assert.ok(ends.length >= 4, String(ends))
  for (const address of ends) assert.ok(opens(address), address)
})
