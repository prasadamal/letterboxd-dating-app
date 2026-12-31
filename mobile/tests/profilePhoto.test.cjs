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

test('a phone sends a small JPEG, whatever its camera took', async () => {
  const { PHOTO_SIDE } = load('lib/middleSquare.ts')
  const send = async (asset, { broken, base64 = 'abc' } = {}) => {
    const did = []
    const image = { saveAsync: async (options) => { did.push(`save ${options.format} ${options.base64}`); return { base64 } }, release: () => did.push('image away') }
    const context = {
      resize: ({ width }) => did.push(`to ${width}`),
      renderAsync: async () => { if (broken) throw new Error('out of memory'); return image },
      release: () => did.push('released')
    }
    const { photoToSend } = load('lib/profilePhoto.ts', {
      './middleSquare': { PHOTO_SIDE },
      'expo-image-manipulator': { SaveFormat: { JPEG: 'jpeg' }, ImageManipulator: { manipulate: (uri) => { did.push(uri); return context } } }
    })
    const photo = await photoToSend(asset).catch((e) => e.message)
    return [photo.imageBase64 ? `${photo.imageBase64} ${photo.contentType}` : photo, did.join(', ')]
  }
  // 50 megapixels, cut square by the chooser.
  assert.deepEqual(await send({ uri: 'big', width: 6120, height: 6120 }), ['abc image/jpeg', 'big, to 1080, save jpeg true, image away, released'])
  // Never drawn larger than it is; an unknown size counts as large.
  assert.deepEqual(await send({ uri: 'small', width: 640, height: 640 }), ['abc image/jpeg', 'small, save jpeg true, image away, released'])
  assert.deepEqual(await send({ uri: 'unknown', width: 0, height: 0 }), ['abc image/jpeg', 'unknown, to 1080, save jpeg true, image away, released'])
  // What goes wrong is said in plain words, and the picture's memory is given back.
  assert.deepEqual(await send({ uri: 'broken', width: 90 }, { broken: true }), ['This photo can’t be opened. Choose another one.', 'broken, released'])
  assert.match((await send({ uri: 'empty', width: 90 }, { base64: '' }))[0], /can’t be opened/)
})

test('only a browser may leave a chooser unanswered', () => {
  const on = (OS) => load('lib/fileChooser.ts', { 'react-native': { Platform: { OS } } }).chooserAlwaysAnswers
  assert.deepEqual([on('android'), on('ios'), on('web')], [true, true, false])
})
