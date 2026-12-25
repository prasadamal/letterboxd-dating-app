import crypto from 'node:crypto'

/**
 * A count of attempts that every copy of the API shares, kept in Postgres (rate_limit_hits, migration
 * 20261225120000_rate_limits.sql), for express-rate-limit.
 *
 * Render's one process keeps its counts in memory. The Supabase function runs in many short-lived workers, and a
 * count kept in one of them would start again at zero in the next, so its sign-in limits are counted here.
 * Keys are stored as keyed hashes: the table never holds an email or an address.
 *
 * @param {object} options
 * @param {string} options.name Which limiter this is; two limiters never share a count.
 * @param {string} options.secret Key for the hashes.
 * @param {() => Promise<object> | object} options.database The Supabase client, or a function that loads it.
 */
export function databaseRateLimitStore({ name, secret, database }) {
  let windowMs = 0
  const client = () => (typeof database === 'function' ? database() : database)
  const digest = (key) => crypto.createHmac('sha256', String(secret)).update(`${name}\n${key}`).digest('base64url')

  return {
    localKeys: false,
    prefix: `${name}:`,

    init(options) {
      // Taking a hit back (decrement) is only needed by limiters that skip some requests; these limiters don't.
      if (options.skipFailedRequests || options.skipSuccessfulRequests) {
        throw new Error('databaseRateLimitStore does not support skipFailedRequests or skipSuccessfulRequests')
      }
      windowMs = options.windowMs
    },

    async increment(key) {
      const { data, error } = await (await client()).rpc('rate_limit_hit', { p_key: digest(key), p_window_ms: windowMs })
      if (error) throw error
      const row = Array.isArray(data) ? data[0] : data
      if (!row) throw new Error('rate_limit_hit returned no row')
      return { totalHits: Number(row.total_hits), resetTime: new Date(row.resets_at) }
    },

    async decrement() {},

    async resetKey(key) {
      const { error } = await (await client()).from('rate_limit_hits').delete().eq('key', digest(key))
      if (error) throw error
    }
  }
}
