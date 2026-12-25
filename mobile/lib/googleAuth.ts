// Google sign-in on the phone: Google's own account chooser, then the ID token goes to our API
// (/auth/google), which checks it with Google. Needs EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (the OAuth "Web"
// client ID; the Android client with this app's package name and signing SHA-1 must exist in the same
// Google Cloud project). Builds without it hide the Google buttons.
//
// Google is the only way to join on Android, so its window must never be a dead end. Whenever it can't sign someone in,
// Google's page opens in the phone's browser instead (lib/googleBrowser.ts), by itself. The iPhone always takes that way:
// there Google's page opens in Apple's secure sign-in sheet, and its library isn't in the app (react-native.config.js).
import { Platform } from 'react-native'
import { reportClientError } from './errorReports'
import { reopenedFor, signInInBrowser, takeReopened, type BrowserSignIn } from './googleBrowser'

export const GOOGLE_WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim()
export const googleEnabled = Boolean(GOOGLE_WEB_CLIENT_ID) && Platform.OS !== 'web'

type GoogleModule = typeof import('@react-native-google-signin/google-signin')
let mod: GoogleModule | null = null
let configured = false

// Loaded on first use: a build without the native module (Expo Go, web) must still open.
function google(): GoogleModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded lazily on purpose (see above)
  if (!mod) mod = require('@react-native-google-signin/google-signin') as GoogleModule
  if (!configured) {
    mod.GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID })
    configured = true
  }
  return mod
}

export class GoogleSignInError extends Error {}

// Its window closed. Mostly the member closed it, but some phones answer the same after an account was picked, and
// the two can't be told apart (https://react-native-google-signin.github.io/docs/troubleshooting). So the next try
// goes through the browser.
export const GOOGLE_CLOSED_MESSAGE = 'Google closed before you were signed in. Try again.'
const GOOGLE_FAILED_MESSAGE = 'Google couldn’t sign you in. Try again.'
const NO_CONNECTION_MESSAGE = 'No connection. Check your internet and try again.'

const NETWORK_ERROR = '7' // Google's CommonStatusCodes; the library has no name for it

const hasGoogleWindow = Platform.OS === 'android'
// Set once Google's window has failed here; from then on the button opens the browser straight away.
let useBrowser = !hasGoogleWindow

// The web version (googleAuth.web.ts) can leave for Google's page and finish when the app opens again. The phone only
// does that when Android closed the app while the browser was in front.
export type GooglePurpose = 'login' | 'signup' | 'connect'
export type GoogleOptions = { purpose?: GooglePurpose; draft?: Record<string, unknown> }
export function googleRedirectWaiting(purpose: GooglePurpose): boolean {
  return reopenedFor(purpose) !== null
}
export function googleRedirectDraft(purpose: GooglePurpose): Record<string, unknown> | null {
  return reopenedFor(purpose)?.draft ?? null
}

// The secret that goes with a token from the browser (see lib/googleBrowser.ts), until it is sent.
let secretFor: BrowserSignIn | null = null
function keep(signIn: BrowserSignIn | null): string | null {
  secretFor = signIn
  return signIn?.idToken ?? null
}

/** What our API needs with this ID token. */
export function googleCredentials(idToken: string): { idToken: string; secret?: string } {
  return secretFor?.idToken === idToken ? secretFor : { idToken }
}

/** Opens Google's sign-in. Returns the ID token, or null if it closed first (GOOGLE_CLOSED_MESSAGE). */
export async function getGoogleIdToken({ purpose = 'login', draft }: GoogleOptions = {}): Promise<string | null> {
  if (!googleEnabled) throw new GoogleSignInError('Google sign-in isn’t available in this version of the app.')
  try {
    const back = takeReopened(purpose)
    if (back !== undefined) return keep(back)
    if (!useBrowser) {
      const answer = await askGoogleWindow()
      if (answer.idToken) return answer.idToken
      if (!answer.browser) return null
    }
    return keep(await signInInBrowser(GOOGLE_WEB_CLIENT_ID, purpose, draft))
  } catch (err) {
    if (err instanceof GoogleSignInError) throw err
    reportClientError('google-sign-in', `browser: ${err instanceof Error ? err.message : String(err)}`)
    throw new GoogleSignInError(GOOGLE_FAILED_MESSAGE)
  }
}

/**
 * Google's own window over the app: a token, or whether to go on to the browser now. Google refuses with code 10
 * (DEVELOPER_ERROR) when this build's package name and signing SHA-1 aren't registered as an Android OAuth client in
 * Google Cloud; nothing the member does fixes that, and the browser needs no such registration.
 */
async function askGoogleWindow(): Promise<{ idToken?: string; browser: boolean }> {
  try {
    const { GoogleSignin, isErrorWithCode, statusCodes } = google()
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: false })
      // Always show the chooser, so someone with two Google accounts can pick the other one next time.
      await GoogleSignin.signOut().catch(() => null)
      const response = await GoogleSignin.signIn()
      if (response.type === 'success' && response.data.idToken) return { idToken: response.data.idToken, browser: false }
      useBrowser = true
      return { browser: response.type === 'success' }
    } catch (err) {
      const code = isErrorWithCode(err) ? String(err.code) : 'unknown'
      // Logged (no account details) so `adb logcat` and the error reports show what Google said.
      console.warn(`[google] sign-in failed: ${code}`)
      reportClientError('google-sign-in', `code ${code}`)
      if (code === statusCodes.IN_PROGRESS) return { browser: false }
      if (code === NETWORK_ERROR) throw new GoogleSignInError(NO_CONNECTION_MESSAGE)
      useBrowser = true
      return { browser: code !== statusCodes.SIGN_IN_CANCELLED }
    }
  } catch (err) {
    if (err instanceof GoogleSignInError) throw err
    // The library itself is missing or broken in this build.
    useBrowser = true
    return { browser: true }
  }
}

/** Forget the Google account on this phone (on sign-out). Never fails. */
export async function forgetGoogleAccount() {
  if (!googleEnabled || !hasGoogleWindow) return
  try {
    await google().GoogleSignin.signOut()
  } catch {
    // nothing to forget
  }
}
