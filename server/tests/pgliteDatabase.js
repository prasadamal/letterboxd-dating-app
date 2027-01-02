// A real Postgres in memory (PGlite) in the place of the database, for tests in which the API's routes, its services and the
// database functions have to agree. It speaks as much of supabase-js as the admin routes use. Not a test itself
// (run-tests.mjs only runs *.test.js). memoryDatabase.js is the quicker stand-in where no database function matters.
import { readFile } from 'node:fs/promises'

// The tables as the live project has them, before the migrations named in `migrations`.
const TABLES = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE movies(id integer PRIMARY KEY, title text NOT NULL, year integer, genres text[] NOT NULL DEFAULT '{}', franchise text,
    popularity integer NOT NULL DEFAULT 50, in_deck boolean NOT NULL DEFAULT true, origin_language text NOT NULL DEFAULT '', tags text[] NOT NULL DEFAULT '{}');
  CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, password_hash text NOT NULL DEFAULT 'none', display_name text NOT NULL, bio text NOT NULL DEFAULT '',
    hobbies text[] NOT NULL DEFAULT '{}', is_demo boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), language text, birth_date date, terms_accepted_at timestamptz,
    city text NOT NULL DEFAULT '', age integer, gender text, country text, photo_url text, referral_code text, referred_by uuid, taste_vector jsonb, deleted_at timestamptz, email_verified_at timestamptz,
    profile_completion integer NOT NULL DEFAULT 0, discovery_prefs jsonb NOT NULL DEFAULT '{}', last_active_at timestamptz, matchmaking_enabled boolean NOT NULL DEFAULT false, is_active boolean NOT NULL DEFAULT true,
    verification_status text NOT NULL DEFAULT 'unverified', verification_notes text, verified_at timestamptz, favorite_movie_id integer REFERENCES movies(id) ON DELETE SET NULL, interested_in text[] NOT NULL DEFAULT '{}',
    streak_current integer NOT NULL DEFAULT 0, streak_best integer NOT NULL DEFAULT 0, streak_last_day date, prompts jsonb NOT NULL DEFAULT '[]', taste_card_public boolean NOT NULL DEFAULT false, plus_until timestamptz,
    dating_enabled boolean NOT NULL DEFAULT false, auth_version integer NOT NULL DEFAULT 0, top_movie_ids integer[] NOT NULL DEFAULT '{}', hated_movie_ids integer[] NOT NULL DEFAULT '{}', streak_freeze_day date, google_sub text,
    pinned_stamps text[] NOT NULL DEFAULT '{}');
  CREATE TABLE user_ratings(user_id uuid NOT NULL, movie_id integer NOT NULL REFERENCES movies(id) ON DELETE CASCADE, rating text NOT NULL, rated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, movie_id));
  CREATE TABLE diary_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, movie_id integer NOT NULL REFERENCES movies(id) ON DELETE CASCADE, watched_on date NOT NULL DEFAULT now(), stars smallint, note text,
    rewatch boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE watchlist(user_id uuid NOT NULL, movie_id integer NOT NULL REFERENCES movies(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, movie_id));
  CREATE TABLE daily_sets(day date PRIMARY KEY, movie_ids integer[] NOT NULL, slots jsonb NOT NULL DEFAULT '[]', face_off text, algorithm text NOT NULL DEFAULT 'slots-v2', created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE daily_batches(user_id uuid NOT NULL, day date NOT NULL, seq integer NOT NULL DEFAULT 0, movie_ids integer[] NOT NULL, PRIMARY KEY (user_id, day, seq));
  CREATE TABLE challenges(code text PRIMARY KEY, owner_id uuid NOT NULL, day date NOT NULL, movie_ids integer[] NOT NULL, answers jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL DEFAULT 'daily', expires_at timestamptz);
  CREATE TABLE challenge_responses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL, responder_name text NOT NULL, responder_id uuid, answers jsonb NOT NULL, score integer NOT NULL DEFAULT 0, same_count integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE film_friends(user_id uuid NOT NULL, friend_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, friend_id));
  CREATE TABLE matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_a uuid NOT NULL, user_b uuid NOT NULL);
  CREATE TABLE conversations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), match_id uuid NOT NULL);
  CREATE TABLE messages(id bigserial PRIMARY KEY, conversation_id uuid NOT NULL, sender_id uuid NOT NULL, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE user_swipes(id bigserial PRIMARY KEY, swiper_id uuid NOT NULL, target_id uuid NOT NULL, action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE user_deck_stats(user_id uuid PRIMARY KEY);
  CREATE TABLE profile_photos(id bigserial PRIMARY KEY, user_id uuid NOT NULL, url text);
  CREATE TABLE auth_tokens(id bigserial PRIMARY KEY, user_id uuid NOT NULL);
  CREATE TABLE blocks(blocker_id uuid NOT NULL, blocked_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (blocker_id, blocked_id));
  CREATE TABLE reports(id bigserial PRIMARY KEY, reporter_id uuid NOT NULL, reported_id uuid NOT NULL, reason text NOT NULL, details text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'open', created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE moderation_queue(id bigserial PRIMARY KEY, report_id bigint, status text NOT NULL DEFAULT 'open', notes text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE refresh_tokens(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, token_hash text NOT NULL, family_id uuid NOT NULL DEFAULT gen_random_uuid(), expires_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), replaced_by uuid);
  CREATE TABLE push_tokens(id bigserial PRIMARY KEY, user_id uuid NOT NULL, token text NOT NULL, platform text NOT NULL DEFAULT 'android', created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE feedback(id bigserial PRIMARY KEY, user_id uuid, category text NOT NULL, message text NOT NULL, app_version text, platform text, status text NOT NULL DEFAULT 'new', created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE audit_logs(id bigserial PRIMARY KEY, actor_id uuid, action text NOT NULL, resource_type text, resource_id text, metadata jsonb, ip text, request_id text, created_at timestamptz NOT NULL DEFAULT now());
  CREATE VIEW movie_rating_stats AS SELECT movie_id, count(*) FILTER (WHERE rating = 'love')::integer AS likes, count(*) FILTER (WHERE rating = 'hate')::integer AS dislikes,
    count(*) FILTER (WHERE rating = 'skip')::integer AS not_seen, count(*) FILTER (WHERE rating = 'meh')::integer AS so_so FROM user_ratings GROUP BY movie_id;
`
const FILM_MIGRATIONS = ['20261203120000_wikidata_film_lookup', '20261206120000_film_posters', '20270101120000_year_list_films', '20270101180000_upcoming_films', '20270102100000_posters_by_name']

const name = (word) => `"${String(word).replace(/"/g, '""')}"`

/** Puts a fresh database in the place of `supabase` until `restore()`. `sql(text, args)` asks it directly. */
export async function usePgliteDatabase(supabase, migrations = []) {
  const { PGlite } = await import('@electric-sql/pglite')
  const iso = (value) => new Date(value.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString()
  // As PostgREST writes them: a date as text, a moment as ISO.
  const db = new PGlite({ parsers: { 1082: (value) => value, 1184: iso, 20: Number } })
  await db.exec(TABLES)
  for (const file of [...FILM_MIGRATIONS, ...migrations]) await db.exec(await readFile(new URL(`../../supabase/migrations/${file}.sql`, import.meta.url), 'utf8'))
  const sql = async (text, args = []) => (await db.query(text, args)).rows
  const original = { from: supabase.from, rpc: supabase.rpc, storage: Object.getOwnPropertyDescriptor(supabase, 'storage') }
  const answer = (run) => run().then((rows) => ({ data: rows, error: null }), (error) => ({ data: null, count: null, error: { code: error.code, message: error.message } }))

  supabase.from = (table) => {
    const args = []
    const give = (value) => `$${args.push(value)}`
    const where = []
    const sorts = []
    let op = 'select', columns = '*', values = null, options = {}, limit = '', wantCount = false, head = false, returning = false
    const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'LIKE', ilike: 'ILIKE' }
    const test = (column, operator, value) => {
      if (operator === 'is') return `${name(column)} IS ${value === null ? 'NULL' : String(value)}`
      if (operator === 'in') return `${name(column)}::text = ANY (${give(value.map(String))}::text[])`
      return `${name(column)} ${OPS[operator]} ${give(value)}`
    }
    const list = () => (columns === '*' ? '*' : columns.split(',').map((one) => name(one.trim())).join(', '))
    const run = async () => {
      const filter = () => (where.length ? ` WHERE ${where.map((one) => one()).join(' AND ')}` : '')
      if (op === 'insert' || op === 'upsert') {
        const rows = [values].flat()
        const keys = [...new Set(rows.flatMap(Object.keys))]
        const text = `INSERT INTO ${name(table)} (${keys.map(name).join(', ')}) VALUES ${rows.map((row) => `(${keys.map((key) => (row[key] === undefined ? 'DEFAULT' : give(row[key]))).join(', ')})`).join(', ')}`
        const conflict = options.onConflict?.split(',').map((one) => one.trim())
        const change = keys.filter((key) => !conflict?.includes(key)).map((key) => `${name(key)} = excluded.${name(key)}`).join(', ')
        return sql(`${text}${conflict ? ` ON CONFLICT (${conflict.map(name).join(', ')}) DO ${options.ignoreDuplicates || !change ? 'NOTHING' : `UPDATE SET ${change}`}` : ''} RETURNING ${list()}`, args)
      }
      if (op === 'update') {
        const set = Object.entries(values).map(([key, value]) => `${name(key)} = ${give(value)}`).join(', ')
        return sql(`UPDATE ${name(table)} SET ${set}${filter()} RETURNING ${list()}`, args)
      }
      if (op === 'delete') return sql(`DELETE FROM ${name(table)}${filter()} RETURNING ${list()}`, args)
      return sql(`SELECT ${list()} FROM ${name(table)}${filter()}${sorts.length ? ` ORDER BY ${sorts.join(', ')}` : ''}${limit}`, args)
    }
    const all = async () => {
      const result = await answer(run)
      if (result.error) return result
      return { data: head || (op !== 'select' && !returning) ? null : result.data, count: wantCount ? result.data.length : null, error: null }
    }
    const one = async (needed) => {
      returning = true
      const { data, error } = await all()
      if (error) return { data: null, error }
      if (needed && data.length !== 1) return { data: null, error: { code: 'PGRST116', message: `${data.length} rows` } }
      return { data: data[0] ?? null, error: null }
    }
    const query = {
      select(wanted = '*', given = {}) { columns = wanted; returning = true; head = Boolean(given.head); wantCount = Boolean(given.count); return query },
      insert(value) { op = 'insert'; values = value; return query },
      upsert(value, given = {}) { op = 'upsert'; values = value; options = given; return query },
      update(value) { op = 'update'; values = value; return query },
      delete() { op = 'delete'; return query },
      not(column, operator, value) { where.push(() => `NOT (${test(column, operator, value)})`); return query },
      // Only what the services here ask: 'a.eq.1,b.eq.2'.
      or(filter) { where.push(() => `(${filter.split(',').map((part) => { const [column, operator, ...value] = part.split('.'); return test(column, operator, value.join('.')) }).join(' OR ')})`); return query },
      order(column, { ascending = true } = {}) { sorts.push(`${name(column)} ${ascending ? 'ASC' : 'DESC'}`); return query },
      limit(n) { limit = ` LIMIT ${Number(n)}`; return query },
      range(from, to) { limit = ` LIMIT ${to - from + 1} OFFSET ${Number(from)}`; return query },
      maybeSingle: () => one(false),
      single: () => one(true),
      then: (resolve, reject) => all().then(resolve, reject)
    }
    for (const operator of [...Object.keys(OPS), 'is', 'in']) query[operator] = (column, value) => (where.push(() => test(column, operator, value)), query)
    return query
  }
  supabase.rpc = (fn, given = {}) =>
    answer(async () => {
      const [{ proretset: set, kind }] = await sql(`SELECT p.proretset, t.typtype AS kind FROM pg_proc p JOIN pg_type t ON t.oid = p.prorettype WHERE p.proname = $1`, [fn])
      const keys = Object.keys(given)
      const rows = await sql(`SELECT * FROM ${name(fn)}(${keys.map((key, i) => `${name(key)} := $${i + 1}`).join(', ')}) AS result`, keys.map((key) => given[key]))
      return set || kind === 'c' ? rows : rows[0]?.result ?? null
    })
  // No photos anywhere.
  Object.defineProperty(supabase, 'storage', { configurable: true, value: { from: () => ({ list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }) }) } })
  return {
    sql,
    restore: async () => {
      Object.assign(supabase, { from: original.from, rpc: original.rpc })
      if (original.storage) Object.defineProperty(supabase, 'storage', original.storage)
      else delete supabase.storage
      await db.close()
    }
  }
}
