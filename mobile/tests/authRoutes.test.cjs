// Android Back after signing in used to return to the welcome / log-in screens (and after signing out,
// back into the app), because those screens stayed in the navigation history. The root Stack now closes
// each group with Stack.Protected, which removes its screens from the history when sign-in changes.
// This checks the layout keeps that shape as screens are added.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const layout = fs.readFileSync('app/_layout.tsx', 'utf8')

function group(guard) {
  const start = layout.indexOf(`<Stack.Protected guard={${guard}}>`)
  assert.ok(start >= 0, `a Stack.Protected group with guard={${guard}}`)
  const end = layout.indexOf('</Stack.Protected>', start)
  return [...layout.slice(start, end).matchAll(/<Stack\.Screen name="([^"]+)"/g)].map((m) => m[1])
}

function routeFiles(dir = 'app', prefix = '') {
  const names = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    // +native-intent reads the links that open the app; it shows nothing.
    if (entry.name.startsWith('_') || entry.name.startsWith('+native-intent')) continue
    if (entry.isDirectory()) {
      // A group folder like (tabs) is one screen of the root Stack; other folders hold routes like chat/[userId].
      if (entry.name.startsWith('(')) names.push(entry.name)
      else names.push(...routeFiles(path.join(dir, entry.name), `${prefix}${entry.name}/`))
    } else if (entry.name.endsWith('.tsx')) {
      names.push(prefix + entry.name.replace(/\.tsx$/, ''))
    }
  }
  return names
}

test('welcome, log-in and trying today\u2019s films are closed once signed in', () => {
  const signedOutOnly = group('!signedIn')
  assert.deepEqual(signedOutOnly.sort(), ['login', 'try', 'welcome'])
})

test('the app itself is closed when signed out', () => {
  const signedInOnly = group('signedIn')
  for (const name of ['(tabs)', 'settings', 'chat/[userId]', 'friends', 'edit-profile', 'meet', 'meet-setup']) {
    assert.ok(signedInOnly.includes(name), `${name} needs a signed-in member`)
  }
})

test('sign-up stays open after the account is created (its photo step runs signed in)', () => {
  assert.ok(!group('!signedIn').includes('signup'))
  assert.ok(!group('signedIn').includes('signup'))
  assert.match(layout, /<Stack\.Screen name="signup" \/>/)
})

test('every screen file is declared exactly once', () => {
  const declared = [...layout.matchAll(/<Stack\.Screen name="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(declared).size, declared.length, 'no screen is declared twice')
  assert.deepEqual([...declared].sort(), routeFiles().sort(), 'a screen left undeclared would be open to everyone')
})

// Such a page scrolls up behind the phone's clock and battery; its words ran into them.
test('a page without a title bar keeps the clock’s strip clear', () => {
  assert.match(layout, /screenLayout=[\s\S]{0,160}!options\.headerShown && <ClockStrip \/>/)
  assert.match(fs.readFileSync('components/ui/ClockStrip.tsx', 'utf8'), /pointerEvents="none"[\s\S]*height: top/, 'and taps go through it')
})
