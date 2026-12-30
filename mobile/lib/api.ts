import Constants from 'expo-constants'
import { ask } from './secondLine'
import { clearTokens, getAccessToken, getRefreshToken, saveTokens } from './session'

const fallbackDev =
  Constants.expoConfig?.hostUri?.split(':').shift() === 'localhost'
    ? 'http://localhost:4000/api'
    : `http://${Constants.expoConfig?.hostUri?.split(':').shift() || '10.0.2.2'}:4000/api`

// Release builds must be built with EXPO_PUBLIC_API_URL (an EAS environment variable, see LAUNCH_GUIDE.md); the LAN fallback is dev-only.
export const API_BASE = (process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? fallbackDev : '')).replace(/\/$/, '')
export const API_CONFIGURED = Boolean(API_BASE) && !API_BASE.includes('YOUR_PRODUCTION_API_HOST')

export class ApiError extends Error {
  status: number
  code?: string
  /** The rest of what our server said with it. */
  data?: Record<string, unknown>

  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.data = data
  }
}

// When our server can't answer, someone else does in its place: its host, or a Wi-Fi sign-in page. None of that is ours to
// read, and its status says nothing about the member, so the app says this instead of "Request failed", a parsing error or
// the host's own words, and signs nobody out over it.
const NO_ANSWER = 'TwoTickets isn’t answering right now. Try again in a minute.'
const NO_CONNECTION = 'No connection. Check your internet and try again.'

// Our server always answers in JSON. So does Supabase when it answers instead, but it names its own failures: in a header
// (https://supabase.com/docs/guides/functions/error-codes; EDGE_FUNCTION_ERROR only means that our server's answer was an
// error), in the answer itself, where a browser hides the header from the app, or with statuses our server never uses:
// allowance used up, project paused, database too slow, out of resources.
const HOSTS_OWN_STATUS = [402, 540, 544, 546]
const HOSTS_OWN_CODE =
  /^(BOOT|WORKER|IDLE|LOAD_FUNCTION|NOT_FOUND_FUNCTION|UNAUTHORIZED)_|^(RATE_LIMIT_EXCEEDED|INVALID_URL|INVALID_RESPONSE_STATUS_CODE)$/

/** An answer of our own server, read. */
type Answer = { status: number; ok: boolean; said: any }

/** Reads an answer; null if it is not our server's, or broke off on the way. */
async function ourAnswer(res: Response): Promise<Answer | null> {
  const hostSays = res.headers.get('sb-error-code')
  if (hostSays && hostSays !== 'EDGE_FUNCTION_ERROR') return null
  if (HOSTS_OWN_STATUS.includes(res.status) || !/json/i.test(res.headers.get('content-type') ?? '')) return null
  try {
    const said = await res.json()
    if (!res.ok && (HOSTS_OWN_CODE.test(said?.code) || said?.message === 'Requested function was not found')) return null
    return { status: res.status, ok: res.ok, said }
  } catch {
    return null
  }
}

// On the phone a request fails only without a connection. A browser also hides the host's own answers from the app (they
// don't name our website), so on the web only the browser itself can say that it is offline.
const offline = () => typeof document === 'undefined' || !navigator.onLine

// The server is a Supabase function, which runs near the caller unless told otherwise. The database is in Mumbai and an
// answer takes several questions to it, so the function has to run there too, wherever the member is.
const SERVER_REGION = { 'x-region': 'ap-south-1' }

// An answer takes about a second. The limit leaves room for sending a photo over a slow connection.
const REQUEST_TIMEOUT_MS = 70_000
class TooLate extends Error {}

export async function timedFetch(url: string, options: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  let late = false
  if (options.signal?.aborted) controller.abort()
  options.signal?.addEventListener('abort', abort)
  // Goes on once the answer has begun, because it can stop halfway. When all of it is there, stopping it does nothing.
  const timeout = setTimeout(() => { late = true; abort() }, timeoutMs)
  try { return await ask(url, { ...options, headers: { ...SERVER_REGION, ...(options.headers as Record<string, string> | undefined) }, signal: controller.signal }) }
  catch (err) { clearTimeout(timeout); throw late ? new TooLate() : err }
  finally { options.signal?.removeEventListener('abort', abort) }
}

// While the host answers in the server's place, the app asks after the server again after these pauses, for a minute
// altogether: a new copy of it starts within seconds, and an outage that lasts longer is better said than waited for.
const KNOCK_AGAIN_MS = [2_000, 4_000, 8_000, 15_000, 30_000]
let knocking: Promise<boolean> | null = null

async function knock(): Promise<boolean> {
  for (const pause of [0, ...KNOCK_AGAIN_MS]) {
    if (pause) await new Promise((resolve) => setTimeout(resolve, pause))
    try {
      if (await ourAnswer(await timedFetch(`${API_BASE}/health`, { method: 'GET' }))) return true
    } catch (err) {
      if (err instanceof TooLate || offline()) return false
    }
  }
  return false
}

/** True once our own server answers. Everything that waits for it shares the same knocks. */
function serverAwake(): Promise<boolean> {
  knocking ??= knock().finally(() => {
    knocking = null
  })
  return knocking
}

/**
 * Asks after the server in the background when the app opens, so a copy of it is already running when the person has read
 * the first screen. Never throws and never blocks anything.
 */
export function wakeServer(): void {
  if (API_CONFIGURED) serverAwake().catch(() => undefined)
}

/**
 * Our server's answer to a request. If the host answered in its place, the app waits until the server is there and sends
 * the request once more: always if it never reached the server (429, 503), and otherwise only if a second time does no harm.
 */
async function send(request: () => Promise<Response>, twiceIsFine: boolean): Promise<Answer> {
  let again = twiceIsFine
  try {
    const res = await request()
    const answer = await ourAnswer(res)
    if (answer) return answer
    if (res.status === 429 || res.status === 503) again = true
  } catch (err) {
    if (err instanceof TooLate) again = false
    else if (offline()) throw new ApiError(NO_CONNECTION, 0, 'NETWORK')
  }
  if (again && (await serverAwake())) {
    const answer = await request().then(ourAnswer, () => null)
    if (answer) return answer
  }
  throw new ApiError(NO_ANSWER, 0, 'NO_ANSWER')
}

let refreshInFlight: Promise<string | null> | null = null

// Set by the auth provider: called when the server rejects the saved refresh token, so the app shows
// the signed-out screens instead of failing every request while still looking signed in.
let sessionExpired: (() => void) | null = null
export function onSessionExpired(handler: (() => void) | null): void {
  sessionExpired = handler
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight

  refreshInFlight = (async () => {
    const refreshToken = await getRefreshToken()
    if (!refreshToken) return null
    // While the server answers, the person may sign out, or in with another account (on the web: in another tab). The
    // answer is about the session before: it must not bring that one back, nor end the new one.
    const replaced = async () => (await getRefreshToken()) !== refreshToken

    // The server takes the same token a second time as long as the new one is unused.
    const res = await send(
      () =>
        timedFetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken })
        }),
      true
    )

    if (!res.ok) {
      // Only a rejected refresh token ends the session; a server hiccup should not sign the user out.
      if (res.status === 400 || res.status === 401) {
        if (await replaced()) throw new ApiError('Your sign-in changed. Please try again.', 0, 'SESSION_CHANGED')
        await clearTokens()
        try { sessionExpired?.() } catch { /* the request still fails as signed out */ }
        return null
      }
      throw new ApiError('The server is temporarily unavailable. Please try again.', res.status, 'REFRESH_UNAVAILABLE')
    }

    const data = res.said as { token?: string; refreshToken?: string } | null
    if (!data?.token) throw new ApiError(NO_ANSWER, 0, 'REFRESH_UNAVAILABLE')
    if (!(await replaced())) await saveTokens(data.token, data.refreshToken)
    return data.token
  })()

  try {
    return await refreshInFlight
  } finally {
    refreshInFlight = null
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const skipRefresh =
    path.startsWith('/auth/refresh') || path.startsWith('/auth/login') || path.startsWith('/auth/signup')

  const request = async (accessToken: string | null | undefined) => {
    // A 401 retry rotates refresh credentials. Logout must revoke that new token,
    // rather than submitting the now-revoked token captured before the retry.
    // Once the phone has forgotten the session (endSession), the first one still ends all that came from it.
    const signingOut = path === '/auth/logout' && typeof options.body === 'string' ? JSON.parse(options.body) : null
    const body = signingOut
      ? JSON.stringify({ ...signingOut, refreshToken: (await getRefreshToken()) ?? signingOut.refreshToken })
      : options.body
    return timedFetch(`${API_BASE}${path}`, {
      ...options,
      body,
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(options.headers || {})
      }
    })
  }

  if (!API_CONFIGURED) throw new ApiError('This build has no server configured. Please update the app.', 0, 'NO_API')

  // Prefer the stored token: it is the freshest after a background refresh, while callers may hold an old one.
  let accessToken = (await getAccessToken()) ?? token
  // Reading; and signing in, where a second time finds the account of the first.
  const twiceIsFine = !options.method || options.method === 'GET' || ['/auth/google', '/auth/apple', '/auth/login'].includes(path)
  let res = await send(() => request(accessToken), twiceIsFine)

  if (res.status === 401 && !skipRefresh) {
    const nextToken = await refreshAccessToken()
    if (nextToken) {
      accessToken = nextToken
      res = await send(() => request(accessToken), twiceIsFine)
    }
  }

  if (!res.ok) throw new ApiError(res.said?.message || NO_ANSWER, res.status, res.said?.code, res.said ?? undefined)
  return res.said as T
}

// Longer than the server takes to start (about 5 seconds).
const SIGN_OUT_WAIT_MS = 8_000

/**
 * Asks the server to end this session, for a few seconds at most: signing out must not depend on the connection. On a weak
 * one the person used to look at the busy button for minutes. The request carries on by itself. Answers whether the server
 * said that the session is over (also when it was over before). Never throws.
 */
export async function endSession(refreshToken: string | null, pushToken: string | null): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const told = await Promise.race([
    apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken, pushToken }) }).then(
      () => true,
      (err) => err instanceof ApiError && err.status === 401
    ),
    new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), SIGN_OUT_WAIT_MS) })
  ])
  clearTimeout(timer)
  return told
}

/** A session that the phone has forgotten and the server hasn't (see leftSession.ts). */
export type LeftSession = { accessToken: string | null; refreshToken: string | null; pushToken: string | null }

/**
 * Ends it now, as the account it belongs to: never with the sign-in that the phone holds. `renewed` is told of new tokens
 * before they are used, so that an attempt that breaks off can be made again. True when there is nothing left to end.
 */
export async function endLeftSession(left: LeftSession, renewed: (left: LeftSession) => Promise<void>): Promise<boolean> {
  if (!API_CONFIGURED) return false
  const post = (path: string, body: object, accessToken?: string | null) =>
    send(
      () =>
        timedFetch(`${API_BASE}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
          body: JSON.stringify(body)
        }),
      true
    )
  const goodbye = (session: LeftSession) =>
    post('/auth/logout', { refreshToken: session.refreshToken, pushToken: session.pushToken }, session.accessToken)

  let res = await goodbye(left)
  if (res.status === 401 && left.refreshToken) {
    const fresh = await post('/auth/refresh', { refreshToken: left.refreshToken })
    if (fresh.ok && fresh.said?.token) {
      const next = { ...left, accessToken: fresh.said.token, refreshToken: fresh.said.refreshToken ?? left.refreshToken }
      await renewed(next)
      res = await goodbye(next)
    } else res = fresh
  }
  // 400 and 401: the server knows no such session any more, and won't on the next try either.
  return res.ok || res.status === 400 || res.status === 401
}
