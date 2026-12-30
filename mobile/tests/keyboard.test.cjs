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

// Android scrolls to the box being typed in by itself; the iPhone left half of the report's box behind the keyboard.
test('where a page with a text box scrolls, it also does so on an iPhone', () => {
  const room = path.join('components', 'ui', 'Keyboard.tsx')
  const scrolls = files.filter((f) => f !== room && /<KeyboardRoom\b/.test(read(f)) && /<(RoomScroll|ScrollView)\b/.test(read(f)))
  const withBoxes = scrolls.filter((f) => {
    const [, inside = ''] = read(f).match(/<ScrollView\b(?![^>]*horizontal)([\s\S]*?)<\/ScrollView>/) || []
    return /<TextInput\b|\{children\}/.test(inside)
  })
  assert.deepEqual(withBoxes, [], 'use RoomScroll (components/ui/Keyboard.tsx)')
  assert.ok(scrolls.filter((f) => /<RoomScroll\b/.test(read(f))).length >= 5, 'found the pages')
})

test('the page moves just far enough for the box being typed in', () => {
  const { scrollToShow } = keyboardHelper({ up: true })
  const page = { offset: 0, room: 400 }
  assert.equal(scrollToShow({ ...page, top: 100, height: 60 }), null, 'in sight already')
  assert.equal(scrollToShow({ ...page, top: 450, height: 64 }), 450 + 64 + 16 - 400, 'below the keyboard')
  assert.equal(scrollToShow({ ...page, top: 360, height: 64 }), 40, 'half behind it')
  assert.equal(scrollToShow({ offset: 500, room: 400, top: 300, height: 60 }), 284, 'above the page’s top')
  assert.equal(scrollToShow({ offset: 100, room: 400, top: 4, height: 60 }), 0, 'never past the top')
  // A text longer than the room: it begins at the top, and one that is being read further down stays where it is.
  assert.equal(scrollToShow({ ...page, top: 200, height: 900 }), 184)
  assert.equal(scrollToShow({ offset: 500, room: 400, top: 200, height: 900 }), null)
})

test('while a text grows, the line being typed stays where it is', () => {
  const { scrollToShow } = keyboardHelper({ up: true })
  assert.equal(scrollToShow({ offset: 130, room: 400, top: 450, height: 84, grew: 20 }), 150, 'another line at the end')
  assert.equal(scrollToShow({ offset: 500, room: 400, top: 200, height: 900, grew: 20 }), 520, 'in the middle of a long text')
  assert.equal(scrollToShow({ offset: 0, room: 400, top: 100, height: 84, grew: 20 }), null, 'room enough')
  assert.equal(scrollToShow({ offset: 130, room: 400, top: 450, height: 64, grew: -20 }), null, 'a line less')
})

// The helper itself, with a stand-in for the phone. On Android 10 and older a window that takes over an open keyboard never
// hears of it: the film search, opened over a profile being typed in, had "Cancel" behind the keyboard.
function keyboardHelper({ os = 'android', up }) {
  const ts = require('typescript')
  const waiting = new Set()
  const phone = { dismissed: 0, says: (name) => name === 'keyboardDidHide' && [...waiting].forEach((tell) => tell()), waiting }
  const modules = {
    react: {},
    'react/jsx-runtime': {},
    'react-native': {
      Keyboard: {
        isVisible: () => up,
        dismiss: () => phone.dismissed++,
        addListener: (name, tell) => (assert.equal(name, 'keyboardDidHide'), waiting.add(tell), { remove: () => waiting.delete(tell) })
      },
      Platform: { OS: os },
      StyleSheet: { create: (styles) => styles }
    },
    'expo-router/react-navigation': {}
  }
  const { outputText } = ts.transpileModule(read(path.join('components', 'ui', 'Keyboard.tsx')), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', outputText)(module, module.exports, (name) => modules[name])
  return { phone, onceKeyboardIsGone: module.exports.onceKeyboardIsGone, scrollToShow: module.exports.scrollToShow }
}

test('a window with a text box waits until the page\'s keyboard is gone, and opens once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { phone, onceKeyboardIsGone } = keyboardHelper({ up: true })
  let opened = 0
  onceKeyboardIsGone(() => opened++)
  assert.deepEqual([phone.dismissed, opened], [1, 0], 'the keyboard is sent away first')
  phone.says('keyboardDidHide')
  assert.equal(opened, 1)
  // Neither the time limit nor the next keyboard opens it again.
  t.mock.timers.tick(5000)
  phone.says('keyboardDidHide')
  assert.deepEqual([opened, phone.waiting.size], [1, 0])
})

test('the window opens all the same when the phone never says that the keyboard is gone', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { phone, onceKeyboardIsGone } = keyboardHelper({ up: true })
  let opened = 0
  onceKeyboardIsGone(() => opened++)
  t.mock.timers.tick(499)
  assert.equal(opened, 0)
  t.mock.timers.tick(1)
  phone.says('keyboardDidHide')
  assert.deepEqual([opened, phone.waiting.size], [1, 0])
})

test('with no keyboard, on an iPhone and in a browser, the window opens at once', () => {
  for (const at of [{ up: false }, { up: true, os: 'ios' }, { up: true, os: 'web' }]) {
    const { phone, onceKeyboardIsGone } = keyboardHelper(at)
    let opened = 0
    onceKeyboardIsGone(() => opened++)
    assert.deepEqual([opened, phone.dismissed], [1, 0], JSON.stringify(at))
  }
})

test('a window that starts with the cursor in its text box opens that way', () => {
  const windows = files.filter((f) => /<Modal\b/.test(read(f)) && /\bautoFocus\b/.test(read(f)))
  assert.deepEqual(windows, [path.join('components', 'FilmPicksPicker.tsx')])
  for (const file of windows) {
    assert.match(read(file), /onceKeyboardIsGone\(\(\) => setEditing\(/, file)
    // Android's keyboard comes once the window is up; with `autoFocus` only the cursor came.
    assert.match(read(file), /autoFocus=\{Platform\.OS !== 'android'\}/, file)
    assert.match(read(file), /<Modal [^>]*onShow=\{startTyping\}/, file)
  }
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
