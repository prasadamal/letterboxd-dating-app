// Sign in with Apple is for the iPhone app (appleAuth.ios.ts). On Android and the web there is no button for it, and
// nothing of Apple's library goes into those versions.
export type AppleSignIn = {
  idToken: string
  /** Goes to our server with the token; Apple only ever saw its fingerprint (server/services/appleAuthService.js). */
  secret: string
  /** The first name, which Apple gives only the first time someone signs in. */
  name: string
  /** When Apple answered. */
  at: number
}

export const appleEnabled: boolean = false
export async function askApple(): Promise<AppleSignIn | null> {
  return null
}
export function keepForSignup(_signIn: AppleSignIn): void {}
export function takeForSignup(): AppleSignIn | null {
  return null
}
export function stillGood(_signIn: AppleSignIn | null): _signIn is AppleSignIn {
  return false
}
export async function appleGoodbyeCode(): Promise<string | null> {
  return null
}
