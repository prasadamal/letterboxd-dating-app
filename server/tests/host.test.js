import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { GOOGLE_CLIENT_ID, hostSettings, onSupabase, runInBackground, useSupabaseHost } from '../lib/host.js'

test('Render is the host until the Supabase function says otherwise', () => {
  assert.equal(onSupabase(), false)
  assert.deepEqual(hostSettings(), {})
  useSupabaseHost({ SUPABASE_URL: 'https://abc.supabase.co/' })
  assert.equal(onSupabase(), true)
  assert.equal(hostSettings().NODE_ENV, 'production')
  assert.equal(hostSettings().TRUST_PROXY, '1')
  // Poster links in replies reach the function: <project>/functions/v1 + /api/v1/posters/…
  assert.equal(hostSettings().API_PUBLIC_URL, 'https://abc.supabase.co/functions/v1')
  useSupabaseHost({})
  assert.equal('API_PUBLIC_URL' in hostSettings(), false)
})

test('the function accepts Google sign-ins from the app as it is built', () => {
  useSupabaseHost({ SUPABASE_URL: 'https://abc.supabase.co' })
  assert.equal(hostSettings().GOOGLE_CLIENT_IDS, GOOGLE_CLIENT_ID)
  const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
  const builds = Object.values(JSON.parse(read('mobile/eas.json')).build).map((profile) => profile.env?.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID).filter(Boolean)
  assert.ok(builds.length >= 3)
  for (const id of builds) assert.equal(id, GOOGLE_CLIENT_ID)
  // The web version and the builds made on GitHub.
  for (const file of ['mobile/scripts/build-web.mjs', '.github/workflows/twotickets-web.yml', '.github/workflows/twotickets-aab-play.yml', '.github/workflows/twotickets-apk-github.yml']) {
    assert.ok(read(file).includes(GOOGLE_CLIENT_ID), file)
  }
})

test('work after the reply is handed to the Supabase runtime, and never rejects', async () => {
  const waited = []
  globalThis.EdgeRuntime = { waitUntil: (promise) => waited.push(promise) }
  try {
    let done = false
    const finished = runInBackground(new Promise((resolve) => setTimeout(() => { done = true; resolve('sent') }, 5)))
    const failed = runInBackground(Promise.reject(new Error('push service down')))
    assert.equal(waited.length, 2)
    assert.equal(await finished, undefined)
    assert.equal(done, true)
    assert.equal(await failed, undefined)
    // A query builder is not a promise, only "then"-able: it still runs.
    let ran = false
    await runInBackground({ then: (resolve) => { ran = true; resolve() } })
    assert.equal(ran, true)
  } finally {
    delete globalThis.EdgeRuntime
  }
  // On Render there is no runtime to tell: nothing breaks.
  assert.equal(await runInBackground(Promise.reject(new Error('x'))), undefined)
})
