const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(dir, f.name)) : f.name.endsWith('.tsx') ? [path.join(dir, f.name)] : []))

// People on iPhone use the web version, and there accessibilityState says nothing: VoiceOver never told anyone
// whether the "I'm 18+" box was ticked. aria-checked, aria-selected, aria-expanded and aria-busy work in both.
test('controls give their state in a way screen readers hear on the web too', () => {
  for (const file of [...files('app'), ...files('components')]) {
    const code = fs.readFileSync(file, 'utf8')
    assert.ok(!/accessibilityState=/.test(code), `${file}: use aria-checked and the like instead of accessibilityState`)
    // A tick box or a choice always says whether it is chosen (Chip in components/ui does it for its own).
    for (const [tag] of code.matchAll(/<Pressable\b(?:[^>]|=>)*?accessibilityRole="(?:checkbox|radio)"(?:[^>]|=>)*/g)) assert.match(tag, /aria-checked/, `${file}: ${tag.slice(0, 120)}`)
  }
})

// "Today, tab, 1 of 4" needs the group: without it a tab is announced as a lone tab, or not at all.
test('tabs stand in a tab list', () => {
  for (const file of [...files('app'), ...files('components')]) {
    const code = fs.readFileSync(file, 'utf8')
    if (/<\w+\b(?:[^>]|=>)*?accessibilityRole="tab"/.test(code)) assert.match(code, /accessibilityRole="tablist"/, `${file}: put the tabs in a View with accessibilityRole="tablist"`)
  }
})
