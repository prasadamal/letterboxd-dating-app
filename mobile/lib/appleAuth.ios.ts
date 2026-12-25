// Sign in with Apple on the iPhone: Apple's own sheet (Face ID, "Hide My Email" if someone likes), then its ID token
// goes to our API (/auth/apple), which checks it with Apple's keys. The App Store asks for it wherever an app offers
// Google (guideline 4.8), and nobody needs a Google account to join this way.
import * as Apple from 'expo-apple-authentication'
import * as Crypto from 'expo-crypto'
import type { AppleSignIn } from './appleAuth'
import { reportClientError } from './errorReports'

export type { AppleSignIn }
export const appleEnabled: boolean = true

const FAILED_MESSAGE = 'Apple couldn’t sign you in. Try again.'
// Apple's token lives a little longer than this. Someone who takes longer over the sign-up is asked by Apple again.
const TOKEN_MAX_AGE_MS = 8 * 60_000

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const codeOf = (err: unknown) => String((err as { code?: unknown } | null)?.code ?? 'unknown')
const closed = (err: unknown) => codeOf(err) === 'ERR_REQUEST_CANCELED'

/** Opens Apple's sheet. Null if the member closed it. */
export async function askApple(): Promise<AppleSignIn | null> {
  const secret = hex(Crypto.getRandomBytes(32))
  const nonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, secret)
  let answer: Apple.AppleAuthenticationCredential
  try {
    answer = await Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL], nonce })
  } catch (err) {
    if (closed(err)) return null
    // No account details, only what Apple's library calls the problem.
    reportClientError('apple-sign-in', `code ${codeOf(err)}`)
    throw new Error(FAILED_MESSAGE)
  }
  if (!answer.identityToken) throw new Error(FAILED_MESSAGE)
  return { idToken: answer.identityToken, secret, name: answer.fullName?.givenName?.trim() ?? '', at: Date.now() }
}

// Someone new who tapped "Continue with Apple" on the log-in screen goes on to sign-up. What Apple answered goes with
// them, so they aren't asked by Apple twice, and Apple gives the name only this once. Kept in memory only.
let kept: AppleSignIn | null = null

export function keepForSignup(signIn: AppleSignIn): void {
  kept = signIn
}

/** Once: the next person to open sign-up on this phone starts from nothing. */
export function takeForSignup(): AppleSignIn | null {
  const signIn = kept
  kept = null
  return signIn
}

/** Whether our server would still take this answer. */
export function stillGood(signIn: AppleSignIn | null): signIn is AppleSignIn {
  return signIn !== null && Date.now() - signIn.at < TOKEN_MAX_AGE_MS
}

/**
 * Just before an account that uses Apple is deleted: Apple's sheet gives a one-time code, with which our server ends the
 * Sign in with Apple (guideline 5.1.1). Null if the member closed the sheet, so nothing should be deleted yet; an empty
 * code if Apple can't be asked, and then the deletion goes ahead without it.
 */
export async function appleGoodbyeCode(): Promise<string | null> {
  try {
    return (await Apple.signInAsync({ requestedScopes: [] })).authorizationCode ?? ''
  } catch (err) {
    if (closed(err)) return null
    reportClientError('apple-sign-in', `before deleting: code ${codeOf(err)}`)
    return ''
  }
}
