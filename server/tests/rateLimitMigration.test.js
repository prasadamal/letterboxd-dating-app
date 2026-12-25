import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

test('rate limit migration: counts per key and window, and only the API may use it', async () => {
  const db = new PGlite()
  const hit = async (key, windowMs = 900000) => (await db.query('SELECT * FROM rate_limit_hit($1, $2)', [key, windowMs])).rows[0]
  const scalar = async (sql) => (await db.query(sql)).rows[0]?.result
  try {
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;')
    const migration = await readFile(new URL('../../supabase/migrations/20261225120000_rate_limits.sql', import.meta.url), 'utf8')
    await db.exec(migration)
    await db.exec(migration) // Safe to reapply.

    const first = await hit('key-a')
    assert.equal(first.total_hits, 1)
    const resetsIn = new Date(first.resets_at).getTime() - Date.now()
    assert.ok(resetsIn > 890000 && resetsIn <= 900000, `window ends in about 15 minutes, not ${resetsIn} ms`)
    assert.equal((await hit('key-a')).total_hits, 2)
    const third = await hit('key-a')
    assert.equal(third.total_hits, 3)
    // The window doesn't move with each attempt.
    assert.equal(new Date(third.resets_at).getTime(), new Date(first.resets_at).getTime())
    assert.equal((await hit('key-b')).total_hits, 1)

    // Once its window has ended, a key starts again at one, with a new window.
    await db.exec("UPDATE rate_limit_hits SET reset_at = now() - interval '1 second' WHERE key = 'key-a'")
    const again = await hit('key-a')
    assert.equal(again.total_hits, 1)
    assert.ok(new Date(again.resets_at).getTime() > Date.now())

    await assert.rejects(hit('x'.repeat(201)), /invalid key or window/)
    await assert.rejects(hit('key-c', 0), /invalid key or window/)
    await assert.rejects(hit(null), /invalid key or window/)

    assert.equal(await scalar("SELECT relrowsecurity AS result FROM pg_class WHERE relname = 'rate_limit_hits'"), true)
    for (const role of ['anon', 'authenticated']) {
      assert.equal(await scalar(`SELECT has_function_privilege('${role}', 'public.rate_limit_hit(text,integer)', 'EXECUTE') AS result`), false, role)
      assert.equal(await scalar(`SELECT has_table_privilege('${role}', 'public.rate_limit_hits', 'SELECT') AS result`), false, role)
    }
    assert.equal(await scalar("SELECT has_function_privilege('service_role', 'public.rate_limit_hit(text,integer)', 'EXECUTE') AS result"), true)
  } finally {
    await db.close()
  }
})
