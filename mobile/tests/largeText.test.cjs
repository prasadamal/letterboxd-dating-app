const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')

const read = (file) => fs.readFileSync(file, 'utf8')
const between = (code, from, to) => {
  const start = code.indexOf(from)
  const end = code.indexOf(to, start)
  assert.ok(start >= 0 && end > start, `${from} … ${to}`)
  return code.slice(start, end)
}

// Android lets people make all text up to twice as large. A ticket, a poster or a picture to share doesn't grow
// with it: at 1.3 times the "My top 10" picture lost ends of titles, its "10" and the address at the bottom.
test('words on things drawn at a fixed size keep their size', () => {
  const styles = 'const styles = StyleSheet.create'
  const drawn = {
    'the picture of the ten': read('components/topTen/TopTenBoard.tsx'),
    'the game’s tickets': read('components/topTen/FilmTicket.tsx'),
    'the tickets to choose from': between(read('components/topTen/ChooseFilms.tsx'), 'function SmallTicket(', styles),
    'the tickets on the People tab': between(read('components/topTen/TopTenCard.tsx'), 'function MiniTicket(', styles),
    'the other pictures to share': between(read('components/StoryCards.tsx'), 'function Frame(', 'A preview of a card'),
    posters: read('components/ui/Poster.tsx'),
    initials: read('components/ui/Avatar.tsx')
  }
  for (const [what, code] of Object.entries(drawn)) {
    assert.match(code, /<DrawnText\b/, what)
    assert.doesNotMatch(code, /<Text\b/, `${what}: use DrawnText`)
  }
  assert.match(read('components/ui/DrawnText.tsx'), /allowFontScaling=\{false\}/)
})

// Once Meet people opens there are five tabs in a row: at twice the size they read "Expl…" and "Peo…".
test('tab names stop growing before they are cut off, and numbers stay inside their circles', () => {
  const bar = read('components/ui/FloatingTabBar.tsx')
  assert.match(bar, /styles\.label,[^>]*maxFontSizeMultiplier=\{1\.\d+\}/)
  assert.match(bar, /<DrawnText style=\{styles\.badgeText\}/)
  assert.match(read('app/(tabs)/messages.tsx'), /<DrawnText style=\{styles\.unreadText\}/)
})

test('a button’s words get a second line instead of being cut off', () => {
  const button = between(read('components/ui/index.tsx'), 'export function Button(', '// Round icon button')
  assert.match(button, /numberOfLines=\{2\}/)
})
