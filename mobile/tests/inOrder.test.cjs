const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')
const exported = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/inOrder.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: exported, Map, Promise })
const { inOrder } = exported
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
test('a quick second answer reaches the server after the first, and stays', async () => {
  const server = {}
  const answer = (film, reaction, ms) => inOrder(`rate ${film}`, async () => { await wait(ms); server[film] = reaction })
  await Promise.all([answer(1, 'love', 30), answer(1, 'hate', 1), answer(2, 'meh', 1)])
  assert.deepEqual(server, { 1: 'hate', 2: 'meh' })
})
test('an answer that failed holds nothing up, and only its own caller hears of it', async () => {
  const said = await Promise.allSettled([inOrder('x', async () => { throw new Error('no connection') }), inOrder('x', async () => 'saved')])
  assert.deepEqual(said.map((s) => s.status), ['rejected', 'fulfilled'])
  assert.equal(await inOrder('x', async () => 'again'), 'again')
})
