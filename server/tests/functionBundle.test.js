import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { buildFunction } from '../../scripts/build-function.mjs'

// The Supabase function is one bundled file (scripts/build-function.mjs). Supabase runs it under Deno; Node can run
// the same file, which checks that it holds everything it needs and starts on its own.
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

  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn(process.execPath, [file], {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      PORT: String(port),
      SUPABASE_URL: 'http://127.0.0.1:9',
      SUPABASE_SERVICE_ROLE_KEY: 'test-only-service-key-not-real',
      JWT_SECRET: 'test-only-secret-for-isolated-tests-0123456789',
      JWT_REFRESH_SECRET: 'test-only-refresh-secret-for-tests-0123456789'
    },
    stdio: ['ignore', 'ignore', 'pipe']
  })
  let errors = ''
  child.stderr.on('data', (chunk) => (errors += chunk))
  t.after(() => child.kill())
  const ask = async (url) => {
    for (let i = 0; i < 100; i++) {
      try {
        return await fetch(`http://127.0.0.1:${port}${url}`)
      } catch {
        if (child.exitCode !== null) throw new Error(`The function stopped: ${errors.slice(0, 500)}`)
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    }
    throw new Error(`No answer: ${errors.slice(0, 500)}`)
  }
  const live = await ask('/api/v1/health/live')
  assert.equal(live.status, 200)
  assert.deepEqual(await live.json(), { ok: true })
  const page = await ask('/admin')
  assert.equal(page.status, 404)
})
