import test from 'node:test'
import assert from 'node:assert/strict'

import { scrubReport } from '../lib/scrubReport.js'

test('error reports are logged without emails, tokens or long numbers', () => {
  const out = scrubReport('Failed for asha@example.com with eyJhbGciOiJ.eyJzdWIiOiIx.sig-abc and 9876543210')
  assert.ok(!out.includes('asha@example.com'))
  assert.ok(!out.includes('eyJhbGciOiJ'))
  assert.ok(!out.includes('9876543210'))
  assert.match(out, /\[email\].*\[token\].*\[number\]/)
  assert.equal(scrubReport('code 10'), 'code 10')
})
