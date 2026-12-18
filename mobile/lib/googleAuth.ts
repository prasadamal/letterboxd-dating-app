// Google sign-in on the phone: Google's own account chooser, then the ID token goes to our API
// (/auth/google), which checks it with Google. Needs EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (the OAuth "Web"
// client ID; the Android client with this app's package name and signing SHA-1 must exist in the same
// Google Cloud project). Builds without it hide the Google buttons.
import { Platform } from 'react-native'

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

/** Opens Google's account chooser. Returns the ID token, or null if the member backed out. */
export async function getGoogleIdToken(_options?: GoogleOptions): Promise<string | null> {
  if (!googleEnabled) throw new GoogleSignInError('Google sign-in isn’t available in this version of the app.')
  const { GoogleSignin, isErrorWithCode, statusCodes } = google()
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true })
    // Always show the chooser, so someone with two Google accounts can pick the other one next time.
    await GoogleSignin.signOut().catch(() => null)
    const response = await GoogleSignin.signIn()
    if (response.type !== 'success') return null
    if (!response.data.idToken) throw new GoogleSignInError('Google didn’t confirm your account. Try again.')
    return response.data.idToken
  } catch (err) {
    if (err instanceof GoogleSignInError) throw err
    if (isErrorWithCode(err)) {
      if (err.code === statusCodes.SIGN_IN_CANCELLED) return null
      if (err.code === statusCodes.IN_PROGRESS) return null
      if (err.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new GoogleSignInError('Google Play services are needed to sign in with Google.')
    }
    throw new GoogleSignInError('Could not sign in with Google. Try again.')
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
