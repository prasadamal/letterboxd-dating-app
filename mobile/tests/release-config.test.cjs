const test = require('node:test')
const assert = require('node:assert/strict')
const { releaseConfig } = require('../scripts/release-config.cjs')
const env = { EXPO_PUBLIC_API_URL: 'https://api.twotickets.test/api/v1', EXPO_PUBLIC_WEB_URL: 'https://twotickets.test', EXPO_PUBLIC_EAS_PROJECT_ID: '12345678-1234-1234-1234-123456789abc', EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '637012456949-o0g6gcgmjh03aom7bjau323ob1e4omg9.apps.googleusercontent.com' }
test('release config requires usable API, web and project identity', () => {
  assert.equal(releaseConfig(env).api, env.EXPO_PUBLIC_API_URL)
  for (const url of ['', 'http://api.test/api', 'https://YOUR_PRODUCTION_API_HOST/api', 'https://localhost/api', 'https://user:pass@host.test/api', 'https://host.test/wrong']) {
    assert.throws(() => releaseConfig({ ...env, EXPO_PUBLIC_API_URL: url }))
  }
  assert.throws(() => releaseConfig({ ...env, EXPO_PUBLIC_EAS_PROJECT_ID: '' }))
  assert.throws(() => releaseConfig({ ...env, EXPO_PUBLIC_WEB_URL: '' }))
})

test('a release build without the Google client ID fails, because sign-up is Google-only', () => {
  assert.equal(releaseConfig(env).googleWebClientId, env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID)
  for (const id of [undefined, '', '   ', 'YOUR_WEB_CLIENT_ID', 'https://637-abc.apps.googleusercontent.com', '637-abc.apps.googleusercontent.com.evil.test']) {
    assert.throws(() => releaseConfig({ ...env, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: id }), /EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID/)
  }
})
