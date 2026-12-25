import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { buildFunction } from '../../scripts/build-function.mjs'

// The Supabase function is one bundled file (scripts/build-function.mjs): it must hold everything it needs, start on
// its own, and answer in a runtime that gives it less than Node does.
test('the function bundle builds, carries its data, and answers on its own', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'twotickets-function-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'server.js')
  const { size } = await buildFunction({ to: file })
  assert.ok(size < 10 * 1024 * 1024, `${size} bytes`)
  const code = await readFile(file, 'utf8')
  // The film data is inside, not read from files the function doesn't have; no .env loader, no Swagger files.
  assert.ok(!/readFileSync\(new URL\(/.test(code))
  assert.ok(!code.includes('DOTENV_KEY') && !code.includes('swagger-ui-dist'))
  // Supabase refuses to deploy a function that names one of Node's own modules without "node:".
  const { builtinModules } = await import('node:module')
  const bare = [...code.matchAll(/(?:from\s*|import\s*\(?\s*|require\s*\(\s*)"([^"]+)"/g)]
    .map((match) => match[1]).filter((name) => builtinModules.includes(name.split('/')[0]))
  assert.deepEqual(bare, [])

  // Supabase's runtime follows an older Deno, which gives a bundle like this one no Buffer, setImmediate or global, and
  // timers that are plain numbers (no .unref()). Node is made to look like that; with FUNCTION_DENO, the path of a deno
  // binary, the file runs under the real thing as well (.github/workflows/supabase-function.yml).
  const likeSupabase = `for (const name of ['Buffer', 'setImmediate', 'clearImmediate', 'global']) delete globalThis[name];
    for (const name of ['setTimeout', 'setInterval']) { const timer = globalThis[name]; globalThis[name] = (...args) => Number(timer(...args)) }`
  await answers(t, dir, process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(likeSupabase)}`, file])
  const deno = process.env.FUNCTION_DENO
  if (deno) await answers(t, dir, deno, ['run', '--no-prompt', '--allow-net', '--allow-env', '--allow-sys', `--allow-read=${dir}`, file])
})

/** Starts the function with a runtime and checks that it answers. */
async function answers(t, dir, runtime, args) {
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(runtime, args, {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      DENO_DIR: path.join(dir, 'deno'),
      PORT: String(port),
      SUPABASE_URL: 'http://127.0.0.1:9',
      SUPABASE_SERVICE_ROLE_KEY: 'test-only-service-key-not-real',
      JWT_SECRET: 'test-only-secret-for-isolated-tests-0123456789',
      JWT_REFRESH_SECRET: 'test-only-refresh-secret-for-tests-0123456789'
    },
    // Its log lines go to both; only what it says matters when it fails.
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))
  t.after(() => child.kill())
  const said = () => `${path.basename(runtime)}: ${output.slice(0, 800)}`
  const ask = async (url) => {
    for (let i = 0; i < 200; i++) {
      try {
        // A function that fails halfway through a reply leaves the request hanging.
        return await fetch(`http://127.0.0.1:${port}${url}`, { signal: AbortSignal.timeout(5000) })
      } catch (error) {
        if (child.exitCode !== null) throw new Error(`The function stopped. ${said()}`)
        if (error.name === 'TimeoutError') throw new Error(`No reply to ${url}. ${said()}`)
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }
    throw new Error(`Never started. ${said()}`)
  }
  const live = await ask('/api/v1/health/live')
  assert.equal(live.status, 200, said())
  assert.deepEqual(await live.json(), { ok: true })
  const page = await ask('/admin')
  assert.equal(page.status, 404, said())
  // Uploads: one that is read, one refused for its size, and one that nobody reads.
  const send = async (url, type, body) => (await fetch(`http://127.0.0.1:${port}${url}`, {
    method: 'POST', headers: { 'content-type': type }, body, signal: AbortSignal.timeout(5000)
  })).status
  assert.equal(await send('/api/v1/auth/refresh', 'application/json', '{}'), 400, said())
  assert.equal(await send('/api/v1/users/avatar', 'application/json', JSON.stringify({ imageBase64: 'A'.repeat(4.6 * 1024 * 1024) })), 413, said())
  assert.equal(await send('/api/v1/auth/refresh', 'text/plain', 'A'.repeat(300 * 1024)), 400, said())
}
