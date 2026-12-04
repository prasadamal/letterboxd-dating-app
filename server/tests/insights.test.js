import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

process.env.SUPABASE_URL ||= 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-service-role-key-000000'
process.env.JWT_SECRET ||= 'test-jwt-secret-0000000000'

const { describeInsights, describeMatching, describeDaily, describeFunnel, share } = await import('../services/insightsService.js')
const migrationUrl = new URL('../../supabase/migrations/20261204120000_admin_insights.sql', import.meta.url)

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

async function database() {
  const db = new PGlite()
  // The columns the function reads, as in production.
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE users(id uuid PRIMARY KEY, display_name text, email text, is_demo boolean DEFAULT false, deleted_at timestamptz,
      created_at timestamptz DEFAULT now(), last_active_at timestamptz, profile_completion integer, dating_enabled boolean);
    CREATE TABLE matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_a uuid, user_b uuid, compatibility integer,
      chat_unlocked boolean DEFAULT false, user_a_intro_sent boolean DEFAULT false, user_b_intro_sent boolean DEFAULT false, updated_at timestamptz DEFAULT now());
    CREATE TABLE conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), match_id uuid, created_at timestamptz DEFAULT now());
    CREATE TABLE messages(id bigserial PRIMARY KEY, conversation_id uuid, sender_id uuid, body text, created_at timestamptz DEFAULT now(), read_at timestamptz);
    CREATE TABLE blocks(blocker_id uuid, blocked_id uuid, created_at timestamptz DEFAULT now());
    CREATE TABLE reports(id bigserial PRIMARY KEY, reporter_id uuid, reported_id uuid, reason text, details text, status text, created_at timestamptz DEFAULT now());
    CREATE TABLE movies(id integer PRIMARY KEY, title text, year integer, origin_language text, popularity integer);
    CREATE TABLE movie_rating_stats(movie_id integer, likes integer, dislikes integer, not_seen integer);
    CREATE TABLE user_ratings(user_id uuid, movie_id integer, rating text, rated_at timestamptz DEFAULT now());
    CREATE TABLE daily_batches(user_id uuid, day date, seq integer, movie_ids integer[]);
    CREATE TABLE movie_search_lookups(term text PRIMARY KEY, found integer, looked_up_at timestamptz DEFAULT now());
  `)
  const migration = await readFile(migrationUrl, 'utf8')
  await db.exec(migration)
  await db.exec(migration) // Safe to reapply.
  return db
}

test('insights: match outcomes by score, daily drop-off, unseen films, searches, funnel and safety', async () => {
  const db = await database()
  try {
    // Six real members (one joined 10 days ago and came back), one demo, one deleted.
    for (let i = 1; i <= 6; i++) {
      await db.query(`INSERT INTO users(id, display_name, email, created_at, last_active_at, profile_completion, dating_enabled)
        VALUES ($1, $2, $3, now() - interval '10 days', now() - interval '1 hour', $4, true)`, [uid(i), `Name ${i}`, `p${i}@example.com`, i <= 4 ? 100 : 40])
    }
    await db.query(`INSERT INTO users(id, is_demo, created_at) VALUES ($1, true, now())`, [uid(7)])
    await db.query(`INSERT INTO users(id, deleted_at, created_at) VALUES ($1, now(), now())`, [uid(8)])

    // Match 1 (score 85): both said hello and talked properly. Match 2 (score 45): one hello, later blocked.
    // Match 3 (score 82) involves the demo account and must not count.
    const m1 = (await db.query(`INSERT INTO matches(user_a, user_b, compatibility, chat_unlocked, user_a_intro_sent, user_b_intro_sent)
      VALUES ($1, $2, 85, true, true, true) RETURNING id`, [uid(1), uid(2)])).rows[0].id
    const m2 = (await db.query(`INSERT INTO matches(user_a, user_b, compatibility, user_a_intro_sent) VALUES ($1, $2, 45, true) RETURNING id`, [uid(3), uid(4)])).rows[0].id
    await db.query(`INSERT INTO matches(user_a, user_b, compatibility) VALUES ($1, $2, 82)`, [uid(1), uid(7)])
    const c1 = (await db.query('INSERT INTO conversations(match_id) VALUES ($1) RETURNING id', [m1])).rows[0].id
    const c2 = (await db.query('INSERT INTO conversations(match_id) VALUES ($1) RETURNING id', [m2])).rows[0].id
    for (let i = 0; i < 12; i++) await db.query('INSERT INTO messages(conversation_id, sender_id, body) VALUES ($1, $2, $3)', [c1, uid(i % 2 ? 1 : 2), 'secret text'])
    await db.query('INSERT INTO messages(conversation_id, sender_id, body) VALUES ($1, $2, $3)', [c2, uid(3), 'hello'])
    await db.query('INSERT INTO blocks(blocker_id, blocked_id) VALUES ($1, $2)', [uid(4), uid(3)])
    await db.query(`INSERT INTO reports(reporter_id, reported_id, reason) VALUES ($1, $2, 'spam')`, [uid(4), uid(3)])

    // Daily ten: one member answered all 10, another 3; a demo batch must not count.
    const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    await db.query(`INSERT INTO daily_batches VALUES ($1, current_date, 0, $2), ($3, current_date, 0, $2), ($4, current_date, 0, $2)`, [uid(1), ten, uid(2), uid(7)])
    for (const m of ten) await db.query(`INSERT INTO user_ratings(user_id, movie_id, rating) VALUES ($1, $2, 'love')`, [uid(1), m])
    for (const m of [1, 2, 3]) await db.query(`INSERT INTO user_ratings(user_id, movie_id, rating) VALUES ($1, $2, 'skip')`, [uid(2), m])

    await db.exec(`INSERT INTO movies VALUES (1, 'Obscure', 2001, 'Tamil', 70), (2, 'Famous', 1994, 'English', 90), (3, 'Few answers', 2010, 'Hindi', 40);
      INSERT INTO movie_rating_stats VALUES (1, 1, 0, 9), (2, 9, 1, 0), (3, 0, 0, 2);
      INSERT INTO movie_search_lookups(term, found) VALUES ('premam', 4), ('zzqq film', 0);`)

    const raw = (await db.query('SELECT admin_insights(30) AS r')).rows[0].r
    const text = JSON.stringify(raw)
    assert.ok(!text.includes('secret text') && !text.includes('example.com') && !text.includes('Name 1'), 'no message text, emails or names')

    assert.equal(raw.activity.members, 6, 'demo and deleted accounts are left out')
    assert.deepEqual(raw.matching.map((b) => [b.band, b.matches, b.helloSent, b.bothHellos, b.realConversations, b.blockedOrReported]), [
      ['80+', 1, 1, 1, 1, 0],
      ['under 50', 1, 1, 0, 0, 1]
    ])
    assert.equal(raw.daily.opened, 2)
    assert.equal(raw.daily.answeredAll, 1)
    assert.equal(Number(raw.daily.averageAnswered), 6.5)
    assert.equal(raw.daily.histogram.find((h) => h.answered === 3).days, 1)
    assert.deepEqual(raw.unseenFilms.map((f) => [f.title, Number(f.unseenShare)]), [['Obscure', 0.9], ['Famous', 0]], 'films with under 5 answers are skipped')
    assert.equal(raw.searches.lookups, 2)
    assert.deepEqual(raw.searches.recentNothing.map((s) => s.term), ['zzqq film'])
    assert.equal(raw.funnel.signedUp, 6)
    assert.equal(raw.funnel.profileReady, 4)
    assert.equal(raw.funnel.rated10Films, 1)
    assert.equal(raw.funnel.matched, 4)
    assert.equal(raw.funnel.sentMessage, 3)
    assert.equal(raw.funnel.cameBackAfter7Days, 6)
    assert.equal(raw.safety.reports, 1)
    assert.deepEqual(raw.safety.reportsByReason, [{ reason: 'spam', count: 1 }])

    // An empty database answers too (nothing to divide by).
    await db.exec('TRUNCATE users, matches, conversations, messages, blocks, reports, movies, movie_rating_stats, user_ratings, daily_batches, movie_search_lookups')
    const empty = describeInsights((await db.query('SELECT admin_insights(9999) AS r')).rows[0].r)
    assert.equal(empty.windowDays, 365, 'the period is capped at a year')
    assert.deepEqual(empty.matching.rows, [])
    assert.equal(empty.funnel.steps[0].share, null)

    const can = async (role) => (await db.query(`SELECT has_function_privilege('${role}', 'public.admin_insights(integer)', 'EXECUTE') AS ok`)).rows[0].ok
    assert.equal(await can('anon'), false)
    assert.equal(await can('authenticated'), false)
    assert.equal(await can('service_role'), true)
  } finally {
    await db.close()
  }
})

test('the insights function never reads message text', async () => {
  const sql = await readFile(migrationUrl, 'utf8')
  const code = sql.replace(/--.*$/gm, '')
  assert.ok(!/\bbody\b/i.test(code), 'messages.body is never referenced')
  assert.ok(!/\b(email|display_name|password_hash|details)\b/i.test(code), 'no personal fields are read')
})

const band = (name, matches, bothHellos, extra = {}) => ({ band: name, matches, helloSent: matches, bothHellos, realConversations: 0, blockedOrReported: 0, ...extra })

test('matching findings: working, flat, upside-down and too-small samples', () => {
  assert.match(describeMatching([band('80+', 5, 4), band('under 50', 5, 1)]).findings[0], /Not enough matches yet/)
  assert.match(describeMatching([band('80+', 100, 60), band('under 50', 100, 20)]).findings[0], /The match score works: 80\+ matches start chatting 60%/)
  assert.match(describeMatching([band('80+', 100, 30), band('under 50', 100, 28)]).findings[0], /barely changes/)
  assert.match(describeMatching([band('80+', 100, 10), band('under 50', 100, 40)]).findings[0], /upside down/)
  const risky = describeMatching([band('80+', 100, 60), band('under 50', 50, 20, { blockedOrReported: 6, helloSent: 10 })])
  assert.ok(risky.findings.some((f) => /12% of under 50 matches end in a block or report/.test(f)))
  assert.ok(risky.findings.some((f) => /most people never say hello/.test(f)))
})

test('daily and funnel findings name the biggest drop-off', () => {
  const histogram = Array.from({ length: 11 }, (_, answered) => ({ answered, days: answered === 3 ? 30 : answered === 10 ? 50 : 2 }))
  const daily = describeDaily({ opened: 100, answeredAll: 50, answeredNone: 2, averageAnswered: 6.4, histogram })
  assert.equal(daily.answeredAll, 50)
  assert.ok(daily.findings.some((f) => /most common place to stop is after 3 films/.test(f)))
  assert.match(describeDaily({ opened: 3 }).findings[0], /too few/)

  const funnel = describeFunnel({ signedUp: 100, profileReady: 90, rated10Films: 40, datingOn: 35, matched: 20, sentMessage: 15, joinedOver7DaysAgo: 50, cameBackAfter7Days: 20 })
  assert.deepEqual(funnel.steps.map((s) => s.share), [100, 90, 40, 35, 20, 15])
  assert.ok(funnel.findings.some((f) => /between "Profile ready \(80%\+\)" and "Rated 10\+ films" \(50 people\)/.test(f)))
  assert.ok(funnel.findings.some((f) => /40% of people who joined over a week ago came back/.test(f)))
  assert.equal(share(1, 0), null)
})
