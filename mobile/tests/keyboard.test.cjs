const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
const files = [...walk('app'), ...walk('components')].filter((f) => f.endsWith('.tsx'))
const read = (f) => fs.readFileSync(f, 'utf8')

// Text boxes that live inside a page which already makes room for the keyboard.
const INSIDE = {
  [path.join('components', 'MeetPreferences.tsx')]: [path.join('app', 'settings.tsx'), path.join('app', 'meet-setup.tsx')],
  [path.join('components', 'PromptsEditor.tsx')]: [path.join('app', 'edit-profile.tsx')],
  [path.join('components', 'FilmExplorer.tsx')]: [path.join('app', '(tabs)', 'taste.tsx')],
  [path.join('components', 'SignInHelp.tsx')]: [path.join('components', 'ui', 'Sheet.tsx')],
  [path.join('components', 'TopFourPicker.tsx')]: [path.join('app', 'signup.tsx'), path.join('app', 'pick-four.tsx')],
  [path.join('components', 'topTen', 'AddFilm.tsx')]: [path.join('app', 'top10', 'index.tsx'), path.join('components', 'topTen', 'ChooseFilms.tsx')]
}
const makesRoom = (source) => /<(KeyboardRoom|FormScroll)\b/.test(source)

test('every screen and sheet with a text box makes room for the keyboard', () => {
  const typing = files.filter((f) => /<TextInput\b/.test(read(f)))
  assert.ok(typing.length > 8, 'found the text boxes')
  for (const file of typing) {
    const pages = INSIDE[file] || [file]
    for (const page of pages) {
      assert.ok(makesRoom(read(page)), `${page}: put the page in KeyboardRoom or FormScroll (components/ui/Keyboard.tsx)`)
      // A panel is the other way round: the text box's file shows it.
      if (page.endsWith('Sheet.tsx') && page !== file) assert.match(read(file), /<Sheet\b/, file)
      else if (page !== file) assert.ok(read(page).includes(path.basename(file, '.tsx')), `${page} no longer shows ${file}`)
    }
  }
})

test('nothing uses KeyboardAvoidingView directly: without a behaviour it does nothing on Android', () => {
  const direct = files.filter((f) => f !== path.join('components', 'ui', 'Keyboard.tsx') && /\bKeyboardAvoidingView\b/.test(read(f)))
  assert.deepEqual(direct, [])
  assert.match(read(path.join('components', 'ui', 'Keyboard.tsx')), /<KeyboardAvoidingView behavior="padding"/)
})

test('sheets measure from the top of the screen, because a Modal covers the navigation bar', () => {
  for (const file of files.filter((f) => /<Modal\b/.test(read(f)) && /<KeyboardRoom\b/.test(read(f)))) assert.match(read(file), /<KeyboardRoom offset=\{0\}/, file)
})

// Android's dialog has three buttons; React Native drops the rest without a word. A fourth button in the
// chat menu once cost "Cancel", which left Report and Block as the only ways out.
test('no question offers more choices than Android can show', () => {
  let questions = 0
  for (const file of [...files, ...walk('lib').filter((f) => /\.tsx?$/.test(f))]) {
    const source = read(file)
    for (const match of source.matchAll(/Alert\.alert\(/g)) {
      let depth = 0
      let end = match.index + match[0].length - 1
      do {
        if (source[end] === '(') depth++
        if (source[end] === ')') depth--
        end++
      } while (depth && end < source.length)
      const buttons = (source.slice(match.index, end).match(/\{\s*text:/g) || []).length
      if (buttons > 1) questions++
      assert.ok(buttons <= 3, `${file}: ${buttons} buttons in one Alert`)
    }
  }
  assert.ok(questions >= 5, 'found the questions')
})
