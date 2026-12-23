const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const vm = require('node:vm')

function load(file, modules = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  vm.runInNewContext(code, { exports, Error, require: (name) => modules[name] })
  return exports
}

test('a browser sends the middle square of a photo, never larger than it is', () => {
  const { middleSquare } = load('lib/middleSquare.ts')
  const of = (...size) => ({ ...middleSquare(...size) })
  assert.deepEqual(of(3024, 4032, 1080), { x: 0, y: 504, side: 3024, size: 1080 })
  assert.deepEqual(of(4032, 3024, 1080), { x: 504, y: 0, side: 3024, size: 1080 })
  assert.deepEqual(of(640, 480, 1080), { x: 80, y: 0, side: 480, size: 480 })
  assert.deepEqual(of(1, 1, 1080), { x: 0, y: 0, side: 1, size: 1 })
})

test('a phone sends the photo its chooser made', async () => {
  const { photoToSend } = load('lib/profilePhoto.ts')
  assert.deepEqual({ ...(await photoToSend({ base64: 'abc', mimeType: 'image/png' })) }, { imageBase64: 'abc', contentType: 'image/png' })
  assert.deepEqual({ ...(await photoToSend({ base64: 'abc', mimeType: 'image/heic' })) }, { imageBase64: 'abc', contentType: 'image/jpeg' })
  await assert.rejects(photoToSend({ base64: null }), /can’t be opened/)
})

test('only a browser may leave a chooser unanswered', () => {
  const on = (OS) => load('lib/fileChooser.ts', { 'react-native': { Platform: { OS } } }).chooserAlwaysAnswers
  assert.deepEqual([on('android'), on('ios'), on('web')], [true, true, false])
})
