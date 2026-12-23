// Google sign-in on the phone: Google's own account chooser, then the ID token goes to our API
// (/auth/google), which checks it with Google. Needs EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (the OAuth "Web"
// client ID; the Android client with this app's package name and signing SHA-1 must exist in the same
// Google Cloud project). Builds without it hide the Google buttons.
import { Platform } from 'react-native'
import { reportClientError } from './errorReports'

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

// Google is the only way to join, so whenever its window doesn't get someone in, the screens say what happened and
// link to the web version, which signs in through Google's own page instead (webVersionHelps).
//
// Google answers DEVELOPER_ERROR (code 10) when this build's package name and signing SHA-1 aren't registered
// as an Android OAuth client in Google Cloud, or the consent screen is still in Testing and this account isn't
// a listed tester. Nothing the member does fixes it.
const GOOGLE_SETUP_MESSAGE = 'Google sign-in isn’t set up for this version of the app yet. Use the web version for now; we’re fixing it.'
// Its window closed. Mostly the member closed it, but some phones answer the same after an account was picked, and
// the two can't be told apart (https://react-native-google-signin.github.io/docs/troubleshooting).
export const GOOGLE_CLOSED_MESSAGE = 'Google closed before you were signed in. Try again, or use the web version.'
const GOOGLE_FAILED_MESSAGE = 'Google couldn’t sign you in. Try again, or use the web version.'
const NO_PLAY_SERVICES_MESSAGE = 'Signing in here needs an up-to-date Google Play services app. Update it, or use the web version.'
const WEB_HELPS = new Set([GOOGLE_SETUP_MESSAGE, GOOGLE_CLOSED_MESSAGE, GOOGLE_FAILED_MESSAGE, NO_PLAY_SERVICES_MESSAGE])

/** Whether the web version is a way in after this message (not when the phone is offline, for one). */
export const webVersionHelps = (message: string): boolean => WEB_HELPS.has(message)

const NETWORK_ERROR = '7' // Google's CommonStatusCodes; the library has no name for it

// The web version (googleAuth.web.ts) can leave for Google's page and finish when the app opens again; on the
// phone Google's chooser opens over the app, so there is never anything waiting.
export type GooglePurpose = 'login' | 'signup' | 'connect'
export type GoogleOptions = { purpose?: GooglePurpose; draft?: Record<string, unknown> }
export function googleRedirectWaiting(_purpose: GooglePurpose): boolean {
  return false
}
export function googleRedirectDraft(_purpose: GooglePurpose): Record<string, unknown> | null {
  return null
}

/** Opens Google's account chooser. Returns the ID token, or null if it closed first (GOOGLE_CLOSED_MESSAGE). */
export async function getGoogleIdToken(_options?: GoogleOptions): Promise<string | null> {
  if (!googleEnabled) throw new GoogleSignInError('Google sign-in isn’t available in this version of the app.')
  const { GoogleSignin, isErrorWithCode, statusCodes } = google()
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true })
    // Always show the chooser, so someone with two Google accounts can pick the other one next time.
    await GoogleSignin.signOut().catch(() => null)
    const response = await GoogleSignin.signIn()
    if (response.type !== 'success') return null
    if (!response.data.idToken) throw new GoogleSignInError(GOOGLE_FAILED_MESSAGE)
    return response.data.idToken
  } catch (err) {
    if (err instanceof GoogleSignInError) throw err
    if (isErrorWithCode(err)) {
      // Logged (no account details) so `adb logcat` and the error reports show what Google said.
      console.warn(`[google] sign-in failed: ${err.code}`)
      reportClientError('google-sign-in', `code ${err.code}`)
      if (String(err.code) === '10' || /DEVELOPER_ERROR/i.test(err.message || '')) throw new GoogleSignInError(GOOGLE_SETUP_MESSAGE)
      if (err.code === statusCodes.SIGN_IN_CANCELLED) return null
      if (err.code === statusCodes.IN_PROGRESS) return null
      if (String(err.code) === NETWORK_ERROR) throw new GoogleSignInError('No connection. Check your internet and try again.')
      if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new GoogleSignInError(NO_PLAY_SERVICES_MESSAGE)
    }
    throw new GoogleSignInError(GOOGLE_FAILED_MESSAGE)
  }
}

/** Forget the Google account on this phone (on sign-out). Never fails. */
export async function forgetGoogleAccount() {
  if (!googleEnabled) return
  try {
    await google().GoogleSignin.signOut()
  } catch {
    // nothing to forget
  }
}
