import Constants from 'expo-constants'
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

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

// Our server always answers in JSON. While it sleeps or restarts, the host answers in its place, with a page of its own or
// a bare "Too many requests"; some Wi-Fi sign-in pages do too. None of that is ours to read, and its status says nothing
// about the member, so the app says this instead of "Request failed" or a parsing error.
const NO_ANSWER = 'TwoTickets isn’t answering right now. Try again in a minute.'
const NO_CONNECTION = 'No connection. Check your internet and try again.'
const fromOurServer = (res: Response) => /json/i.test(res.headers.get('content-type') ?? '')

// On the phone a request fails only without a connection. A browser also hides the host's own answers from the app (they
// don't name our website), so on the web only the browser itself can say that it is offline.
const offline = () => typeof document === 'undefined' || !navigator.onLine

// A sleeping free-tier host can need about a minute to wake, so ordinary requests wait longer than usual.
const REQUEST_TIMEOUT_MS = 70_000
class TooLate extends Error {}

async function timedFetch(url: string, options: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  let late = false
  if (options.signal?.aborted) controller.abort()
  options.signal?.addEventListener('abort', abort)
  const timeout = setTimeout(() => { late = true; abort() }, timeoutMs)
  try { return await fetch(url, { ...options, signal: controller.signal }) }
  catch (err) { throw late ? new TooLate() : err }
  finally { clearTimeout(timeout); options.signal?.removeEventListener('abort', abort) }
}

// The host turns some visitors away without waking the server, so the app knocks again after these pauses: for three
// minutes altogether. Seen on 25 December 2026: every visit turned away for two minutes, then the server woke in 19 seconds.
const KNOCK_AGAIN_MS = [3_000, 6_000, 10_000, 15_000, 20_000, 25_000, 25_000, 25_000, 25_000, 25_000]
let knocking: Promise<boolean> | null = null

async function knock(): Promise<boolean> {
  for (const pause of [0, ...KNOCK_AGAIN_MS]) {
    if (pause) await new Promise((resolve) => setTimeout(resolve, pause))
    try {
      if (fromOurServer(await timedFetch(`${API_BASE}/health`, { method: 'GET' }, 90_000))) return true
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
 * Wakes the server in the background when the app opens, so a host that sleeps when idle is already
 * starting while the person reads the first screen. Never throws and never blocks anything.
 */
export function wakeServer(): void {
  if (API_CONFIGURED) serverAwake().catch(() => undefined)
}

/**
 * Our server's answer to a request. If the host answered in its place, the server is woken and the request sent once
 * more: always if the host turned it away at the door (429, 503), and otherwise only if a second time does no harm.
 */
async function send(request: () => Promise<Response>, twiceIsFine: boolean): Promise<Response> {
  let again = twiceIsFine
  try {
    const res = await request()
    if (fromOurServer(res)) return res
    if (res.status === 429 || res.status === 503) again = true
  } catch (err) {
    if (err instanceof TooLate) again = false
    else if (offline()) throw new ApiError(NO_CONNECTION, 0, 'NETWORK')
  }
  if (again && (await serverAwake())) {
    const res = await request().catch(() => null)
    if (res && fromOurServer(res)) return res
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
        await clearTokens()
        try { sessionExpired?.() } catch { /* the request still fails as signed out */ }
        return null
      }
      throw new ApiError('The server is temporarily unavailable. Please try again.', res.status, 'REFRESH_UNAVAILABLE')
    }

    const data = (await res.json().catch(() => null)) as { token?: string; refreshToken?: string } | null
    if (!data?.token) throw new ApiError(NO_ANSWER, 0, 'REFRESH_UNAVAILABLE')
    await saveTokens(data.token, data.refreshToken)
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
    const body = path === '/auth/logout' && typeof options.body === 'string'
      ? JSON.stringify({ ...JSON.parse(options.body), refreshToken: await getRefreshToken() })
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
  const twiceIsFine = !options.method || options.method === 'GET' || path === '/auth/google' || path === '/auth/login'
  let res = await send(() => request(accessToken), twiceIsFine)

  if (res.status === 401 && !skipRefresh) {
    const nextToken = await refreshAccessToken()
    if (nextToken) {
      accessToken = nextToken
      res = await send(() => request(accessToken), twiceIsFine)
    }
  }

  if (!res.ok) {
    const error = await res.json().catch(() => null)
    throw new ApiError(error?.message || NO_ANSWER, res.status, error?.code)
  }

  return res.json().catch(() => {
    throw new ApiError(NO_ANSWER, 0, 'NO_ANSWER')
  })
}
