// How far beside a button a touch still counts, in the browser (lib/web/reach.ts, metro.config.js).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')
const vm = require('node:vm')

const lib = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/web/reach.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: lib })
const reach = (slop) => { const r = lib.reachOf(slop); return r && { ...r } }

test('the touch area reaches out as far as on a phone', () => {
  assert.deepEqual(reach(8), { top: -8, bottom: -8, left: -8, right: -8 })
  assert.deepEqual(reach({ top: 10, left: 4 }), { top: -10, bottom: 0, left: -4, right: 0 })
  for (const none of [undefined, null, 0, {}]) assert.equal(reach(none), null)
})

test('only the web version gets its own button', () => {
  const { resolver } = require('../metro.config.js')
  const file = '/x/node_modules/react-native-web/dist/exports/Pressable/index.js'
  const resolve = (platform, from = '/x/app/home.tsx', filePath = file) =>
    resolver.resolveRequest({ originModulePath: from, resolveRequest: () => ({ type: 'sourceFile', filePath }) }, '../Pressable', platform).filePath
  assert.match(resolve('web'), /lib\/web\/pressable\.tsx$/)
  assert.equal(resolve('android'), file)
  assert.equal(resolve('ios'), file)
  assert.equal(resolve('web', '/x/lib/web/pressable.tsx'), file)
  assert.equal(resolve('web', undefined, '/x/View/index.js'), '/x/View/index.js')
})
