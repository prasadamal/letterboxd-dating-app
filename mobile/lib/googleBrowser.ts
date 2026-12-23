// Google sign-in through the phone's browser, for when Google's own window can't be used (lib/googleAuth.ts says
// when). Google's page opens in a browser sheet over the app, Google sends its answer to google-callback.html on
// ariyoo.app (the address the web version already uses, so nothing more is set up in Google Cloud), and that page
// hands it to the app through its own link, twotickets://google-callback.
//
// Another app on the phone could claim that link and read the answer. So the app keeps a secret on the phone and
// sends Google only its fingerprint (the nonce); our server takes such an answer only together with the secret
// (nonceMatches in server/services/googleAuthService.js).
//
// Android may close the app while the browser is in front. Then the link opens it from the start: what the trip was
// for and the sign-up's answers were noted in secure storage before leaving, and the screen carries on from there.
import * as Crypto from 'expo-crypto'
import * as WebBrowser from 'expo-web-browser'
import type { GooglePurpose } from './googleAuth'
import { WEB_URL } from './profileOptions'
import { secureStorage } from './session'

const RETURN_URL = 'twotickets://google-callback'
const TRIP_KEY = 'twotickets_google_trip'
const TRIP_MAX_AGE_MS = 15 * 60_000
// The browser can report that it closed a moment before the link with the answer arrives.
const LATE_ANSWER_MS = 1200
// Only the Android test build changes these two (e2e/fake-api.mjs stands in for Google and the callback page).
const GOOGLE_PAGE = process.env.EXPO_PUBLIC_GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth'
const CALLBACK_PAGE = process.env.EXPO_PUBLIC_GOOGLE_CALLBACK_URL || `${WEB_URL}/google-callback.html`

type Trip = { state: string; secret: string; purpose: GooglePurpose; at: number; draft?: Record<string, unknown> }
type Answer = { state: string; idToken: string; error: string }
export type BrowserSignIn = { idToken: string; secret: string }

export class GoogleBrowserError extends Error {}

// The trip this app is waiting on, and the answer that came for it.
let waiting: { trip: Trip; onAnswer: (answer: Answer) => void } | null = null
// The app was closed meanwhile and the link opened it again: for the screen the trip started from.
let reopened: { trip: Trip; answer: Answer } | null = null

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

export function isGoogleReturn(url: string): boolean {
  return url.startsWith(RETURN_URL)
}

function readAnswer(url: string): Answer {
  const values: Record<string, string> = {}
  for (const pair of (url.split('?')[1] || '').split('#')[0].split('&')) {
    const at = pair.indexOf('=')
    if (at > 0) values[pair.slice(0, at)] = decodeURIComponent(pair.slice(at + 1))
  }
  return { state: values.state || '', idToken: values.id_token || '', error: values.error || '' }
}

function finish(trip: Trip, answer: Answer): BrowserSignIn | null {
  // The member backed out on Google's page.
  if (answer.error === 'access_denied') return null
  if (answer.error || !answer.idToken) throw new GoogleBrowserError(answer.error || 'no token')
  return { idToken: answer.idToken, secret: trip.secret }
}

/** Opens Google's page in the browser. Null if the member closed it. */
export async function signInInBrowser(clientId: string, purpose: GooglePurpose, draft?: Record<string, unknown>): Promise<BrowserSignIn | null> {
  const secret = hex(Crypto.getRandomBytes(32))
  const trip: Trip = { state: `app.${hex(Crypto.getRandomBytes(16))}`, secret, purpose, at: Date.now(), ...(draft ? { draft } : {}) }
  const nonce = `app.${await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, secret)}`
  await secureStorage.setItem(TRIP_KEY, JSON.stringify(trip)).catch(() => null)
  const query = { client_id: clientId, redirect_uri: CALLBACK_PAGE, response_type: 'id_token', scope: 'openid email profile', prompt: 'select_account', state: trip.state, nonce }
  const url = `${GOOGLE_PAGE}?${Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`
  try {
    const answered = new Promise<Answer>((resolve) => {
      waiting = { trip, onAnswer: resolve }
    })
    const closed = WebBrowser.openAuthSessionAsync(url, RETURN_URL).then(async (result) => {
      if (result.type === 'success') noteGoogleReturn(result.url)
      await new Promise((resolve) => setTimeout(resolve, LATE_ANSWER_MS))
      return null
    })
    const answer = await Promise.race([answered, closed])
    return answer ? finish(trip, answer) : null
  } finally {
    waiting = null
    secureStorage.removeItem(TRIP_KEY).catch(() => null)
  }
}

/** The link with Google's answer came in while the app was open. Only the trip under way may use it. */
export function noteGoogleReturn(url: string): void {
  const answer = readAnswer(url)
  if (waiting && answer.state === waiting.trip.state) waiting.onAnswer(answer)
}

/** The link opened the app from the start: the screen to carry on from, or null if it answers no trip of ours. */
export async function reopenFromGoogle(url: string): Promise<GooglePurpose | null> {
  const answer = readAnswer(url)
  const raw = await secureStorage.getItem(TRIP_KEY).catch(() => null)
  await secureStorage.removeItem(TRIP_KEY).catch(() => null)
  const trip = raw ? (JSON.parse(raw) as Trip) : null
  if (!trip || trip.state !== answer.state || Date.now() - trip.at > TRIP_MAX_AGE_MS) return null
  reopened = { trip, answer }
  return trip.purpose
}

export function reopenedFor(purpose: GooglePurpose): { draft: Record<string, unknown> | null } | null {
  return reopened?.trip.purpose === purpose ? { draft: reopened.trip.draft ?? null } : null
}

/** The answer the app was reopened with, once. */
export function takeReopened(purpose: GooglePurpose): BrowserSignIn | null | undefined {
  if (reopened?.trip.purpose !== purpose) return undefined
  const { trip, answer } = reopened
  reopened = null
  return finish(trip, answer)
}
