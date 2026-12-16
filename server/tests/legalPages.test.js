import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { markdownBlocks, inlineRuns } = await import('../../src/lib/markdown.js')
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('the policy reader keeps headings, paragraphs, lists and bold, and never produces markup', () => {
  const blocks = markdownBlocks('# Title\n\n**Effective:** today  \n**Contact:** a@b.c\n\n## Data\n\n- one **bold** item\n- two\nAfter <script>x</script>\n')
  assert.deepEqual(blocks, [
    { type: 'h1', text: 'Title' },
    { type: 'p', lines: ['**Effective:** today', '**Contact:** a@b.c'] },
    { type: 'h2', text: 'Data' },
    { type: 'ul', items: ['one **bold** item', 'two'] },
    { type: 'p', lines: ['After <script>x</script>'] }
  ])
  assert.deepEqual(inlineRuns('a **b** c'), [{ text: 'a ', bold: false }, { text: 'b', bold: true }, { text: ' c', bold: false }])
  assert.deepEqual(inlineRuns('a **b'), [{ text: 'a ', bold: false }, { text: '**b', bold: false }], 'an unmatched ** stays text')
})

test('the published policy points at the real delete button and the public deletion page', () => {
  const policy = read('../../docs/legal/PRIVACY_POLICY.md')
  assert.match(policy, /Settings → Delete account/)
  assert.doesNotMatch(policy, /Profile → Delete account/)
  const terms = read('../../docs/legal/TERMS_OF_SERVICE.md')
  assert.match(terms, /Settings → Delete account/, 'the terms name the same place as the policy')
  assert.doesNotMatch(terms, /Profile → Delete account/)
  assert.match(policy, /\/delete-account/)
  assert.match(read('../../mobile/app/settings.tsx'), /title="Delete account"/, 'the button the policy names is in Settings')
  const app = read('../../src/App.jsx')
  assert.match(app, /path="\/privacy"/)
  assert.match(app, /path="\/delete-account"/)
  assert.match(app, /path="\/terms"/)
  assert.ok(app.indexOf('path="/terms"') < app.indexOf('path="/*"'), 'the terms page comes before the signed-in catch-all')
  const routes = app.indexOf('path="/privacy"')
  assert.ok(routes < app.indexOf('path="/*"'), 'the public pages come before the signed-in catch-all')
})

test('the app links to the policies on ariyoo.app, and the web sign-up to the hosted terms page, not a file on GitHub', () => {
  const appJson = JSON.parse(read('../../mobile/app.json'))
  assert.equal(appJson.expo.extra.privacyPolicyUrl, 'https://ariyoo.app/legal/twotickets/privacy/')
  assert.equal(appJson.expo.extra.termsUrl, 'https://ariyoo.app/legal/twotickets/terms/')
  const config = read('../../mobile/app.config.js')
  assert.ok(config.includes("privacyPolicyUrl: 'https://ariyoo.app/legal/twotickets/privacy/'") && config.includes("termsUrl: 'https://ariyoo.app/legal/twotickets/terms/'"), 'release builds use the same addresses')
  assert.match(config, /webUrl: values\.web, \.\.\.policies/)
  assert.doesNotMatch(read('../../src/pages/AuthPage.jsx'), /TERMS_OF_SERVICE\.md/)
  assert.match(read('../../src/pages/LegalPages.jsx'), /TERMS_OF_SERVICE\.md\?raw/)
})
