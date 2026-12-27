// Google sign-in on the web version (ariyoo.app/twotickets). Google's own sign-in page opens, Google sends the ID
// token back to public/google-callback.html on this site, and that page hands it to the app. The token then
// goes to our API (/auth/google) exactly as on the phone, which checks it with Google.
//
// Two ways to open Google's page:
// - On a computer: a pop-up, so the page underneath (a half-filled sign-up) stays as it is.
// - On a phone or tablet, in a tab or from the Home Screen: the app itself goes to Google's page and comes back.
//   Phones have no real pop-ups: Chrome makes it a new tab, and on a tester's phone it showed Google's page there at
//   computer size, a tiny box in the middle of the screen. From the iPhone's Home Screen it opens in a separate sheet that can't hand
//   the answer back. The screen that asked notes what it needs to carry on (the sign-up answers) before leaving,
//   and finishes when the app opens again (googleRedirectWaiting).
//
// Google Cloud setup (once, on the OAuth "Web" client EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID):
//   Authorized JavaScript origins: https://ariyoo.app
//   Authorized redirect URIs:      https://ariyoo.app<base>/google-callback.html
// The pop-up is opened straight from the button press (no waiting first), so browsers don't block it.
import { isStandalone } from './installApp'

export const GOOGLE_WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim()
export const googleEnabled = Boolean(GOOGLE_WEB_CLIENT_ID) && typeof window !== 'undefined'

export class GoogleSignInError extends Error {}

// Whoever closes a browser window sees it close.
export const GOOGLE_CLOSED_MESSAGE = ''

const RESULT_KEY = 'twotickets_google_result'
// Set before the app goes to Google's page (phones); read by google-callback.js and by the app.
const REDIRECT_KEY = 'twotickets_google_redirect'
// Long enough to pick an account and type a password; after this the button works again.
const WAIT_MS = 5 * 60_000
// A trip to Google's page older than this is forgotten.
const REDIRECT_MAX_AGE_MS = 15 * 60_000

type GoogleResult = { type: 'twotickets-google'; state: string; idToken: string; error: string }

/** What the Google sign-in is for: each screen only finishes its own trip to Google's page. */
export type GooglePurpose = 'login' | 'signup' | 'connect'
export type GoogleOptions = { purpose?: GooglePurpose; draft?: Record<string, unknown> }

type RedirectTrip = { state: string; nonce: string; purpose: GooglePurpose; returnTo: string; at: number; draft?: Record<string, unknown> }

function randomString() {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

// The base path the app is served from (for example "/twotickets"); scripts/build-web.mjs sets it.
function basePath(): string {
  return (process.env.EXPO_PUBLIC_WEB_BASE_URL || '').replace(/\/$/, '')
}

function tokenNonce(idToken: string): string | null {
  try {
    const payload = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), '='))
    const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))))
    return typeof json.nonce === 'string' ? json.nonce : null
  } catch {
    return null
  }
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function forget(...keys: string[]) {
  for (const key of keys) {
    try {
      localStorage.removeItem(key)
    } catch {
      // storage off: nothing was kept
    }
  }
}

function currentTrip(): RedirectTrip | null {
  const trip = readJson<RedirectTrip>(REDIRECT_KEY)
  if (!trip || typeof trip.state !== 'string' || Date.now() - Number(trip.at) > REDIRECT_MAX_AGE_MS) return null
  return trip
}

function finishedTrip(purpose: GooglePurpose): { trip: RedirectTrip; result: GoogleResult } | null {
  const trip = currentTrip()
  const result = readJson<GoogleResult>(RESULT_KEY)
  if (!trip || trip.purpose !== purpose || !result || result.type !== 'twotickets-google' || result.state !== trip.state) return null
  return { trip, result }
}

/** True when the app has just come back from Google's page for this screen: call the same handler as the button. */
export function googleRedirectWaiting(purpose: GooglePurpose): boolean {
  return typeof window !== 'undefined' && finishedTrip(purpose) !== null
}

/**
 * What the screen noted before going to Google's page (the sign-up answers). It may be back without an answer from
 * Google: someone pressed Back there, and the browser had already let go of this page, so it starts again.
 */
export function googleRedirectDraft(purpose: GooglePurpose): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null
  const trip = currentTrip()
  return trip?.purpose === purpose ? (trip.draft ?? null) : null
}

function checkResult(result: GoogleResult, nonce: string): string | null {
  if (result.error) {
    // access_denied: the member backed out on Google's page.
    if (result.error === 'access_denied') return null
    throw new GoogleSignInError('Could not sign in with Google. Try again.')
  }
  if (!result.idToken || tokenNonce(result.idToken) !== nonce) {
    throw new GoogleSignInError('Google didn’t confirm your account. Try again.')
  }
  return result.idToken
}

function googleUrl(state: string, nonce: string) {
  return (
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: GOOGLE_WEB_CLIENT_ID,
      redirect_uri: `${window.location.origin}${basePath()}/google-callback.html`,
      response_type: 'id_token',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
      nonce
    }).toString()
  )
}

// Phones: leave for Google's page. The promise settles only if the member comes straight back
// without signing in (Back, or Done on iPhone's bar), which shows this same page again.
function goToGoogle(purpose: GooglePurpose, draft?: Record<string, unknown>): Promise<string | null> {
  const state = randomString()
  const nonce = randomString()
  const trip: RedirectTrip = { state, nonce, purpose, returnTo: window.location.pathname + window.location.search, at: Date.now(), ...(draft ? { draft } : {}) }
  try {
    localStorage.removeItem(RESULT_KEY)
    localStorage.setItem(REDIRECT_KEY, JSON.stringify(trip))
  } catch {
    return Promise.reject(new GoogleSignInError('This browser is set to keep nothing, so Google sign-in can’t finish. Open TwoTickets in Safari or Chrome and try again.'))
  }
  return new Promise<string | null>((resolve) => {
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      window.removeEventListener('pageshow', back)
      forget(REDIRECT_KEY)
      resolve(null)
    }
    window.addEventListener('pageshow', back)
    window.location.assign(googleUrl(state, nonce))
  })
}

// A phone or tablet: a finger is the main way to point at things. (A laptop with a touch screen still has its mouse.)
function onPhone(): boolean {
  return window.matchMedia('(pointer: coarse)').matches
}

// Whether this page is the one people are looking at: a pop-up takes its focus.
function inFront(): boolean {
  return document.visibilityState === 'visible' && document.hasFocus()
}

let pending: Promise<string | null> | null = null

/**
 * Opens Google's sign-in. Returns the ID token, or null if the member closed it. On a phone this
 * leaves for Google's page; when the app opens again, googleRedirectWaiting(purpose) is true and calling this
 * again with the same purpose returns the answer.
 */
export function getGoogleIdToken(options: GoogleOptions = {}): Promise<string | null> {
  if (!googleEnabled) return Promise.reject(new GoogleSignInError('Google sign-in isn’t available here yet.'))
  const purpose = options.purpose ?? 'login'
  const back = finishedTrip(purpose)
  if (back) {
    forget(REDIRECT_KEY, RESULT_KEY)
    try {
      return Promise.resolve(checkResult(back.result, back.trip.nonce))
    } catch (err) {
      return Promise.reject(err)
    }
  }
  if (pending) return pending
  if (isStandalone() || onPhone()) return goToGoogle(purpose, options.draft)

  const state = randomString()
  const nonce = randomString()
  const url = googleUrl(state, nonce)

  try {
    localStorage.removeItem(RESULT_KEY)
    localStorage.removeItem(REDIRECT_KEY)
  } catch {
    // storage off: the pop-up's message still arrives
  }
  // Opened before anything is awaited, so it counts as part of the tap.
  const popup = window.open(url, 'twotickets-google', 'popup=yes,width=480,height=680')
  if (!popup) {
    return Promise.reject(new GoogleSignInError('Your browser blocked the Google window. Allow pop-ups for ariyoo.app and try again.'))
  }

  pending = new Promise<string | null>((resolve, reject) => {
    let done = false
    let channel: BroadcastChannel | null = null
    const finish = (value: string | null, error?: Error) => {
      if (done) return
      done = true
      window.removeEventListener('message', onMessage)
      window.removeEventListener('storage', onStorage)
      channel?.close()
      clearInterval(poll)
      clearTimeout(timeout)
      pending = null
      if (error) reject(error)
      else resolve(value)
    }
    const accept = (result: GoogleResult | null) => {
      if (!result || result.type !== 'twotickets-google' || result.state !== state) return
      try {
        localStorage.removeItem(RESULT_KEY)
      } catch {
        // nothing to clear
      }
      try {
        finish(checkResult(result, nonce))
      } catch (err) {
        finish(null, err as Error)
      }
    }
    const readStored = () => {
      try {
        const raw = localStorage.getItem(RESULT_KEY)
        if (raw) accept(JSON.parse(raw) as GoogleResult)
      } catch {
        // not there yet
      }
    }
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      accept(event.data as GoogleResult)
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === RESULT_KEY) readStored()
    }
    window.addEventListener('message', onMessage)
    window.addEventListener('storage', onStorage)
    try {
      channel = new BroadcastChannel('twotickets-google')
      channel.onmessage = (event) => accept(event.data as GoogleResult)
    } catch {
      channel = null
    }
    // The pop-up closed without an answer: the member backed out. But a site can cut its window off from this one
    // (the Cross-Origin-Opener-Policy header), and then it looks closed while someone is still choosing an account in
    // it, and this page would stop listening for the answer. So "closed" counts only once this page is in front again,
    // with a moment for an answer on its way. The timeout below ends the wait for good.
    let closedSince = 0
    const poll = setInterval(() => {
      readStored()
      let closed = false
      try {
        closed = popup.closed
      } catch {
        closed = false
      }
      if (!closed || !inFront()) closedSince = 0
      else if (!closedSince) closedSince = Date.now()
      else if (Date.now() - closedSince > 1000) finish(null)
    }, 600)
    const timeout = setTimeout(() => finish(null), WAIT_MS)
  })
  return pending
}

/** Forgets a trip to Google's page that was never finished (on sign-out): its note can hold the sign-up answers of whoever left. */
export async function forgetGoogleAccount() {
  forget(REDIRECT_KEY, RESULT_KEY)
}

/** What our API needs with this ID token. */
export function googleCredentials(idToken: string): { idToken: string; secret?: string } {
  return { idToken }
}
