// Google sign-in on the web version (ariyoo.app/twotickets): Google's own sign-in page opens in a pop-up, Google
// sends the ID token back to public/google-callback.html on this site, and that page hands it to this window.
// The token then goes to our API (/auth/google) exactly as on the phone, which checks it with Google.
//
// Google Cloud setup (once, on the OAuth "Web" client EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID):
//   Authorized JavaScript origins: https://ariyoo.app
//   Authorized redirect URIs:      https://ariyoo.app<base>/google-callback.html
// The pop-up is opened straight from the button press (no waiting first), so browsers don't block it.

export const GOOGLE_WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim()
export const googleEnabled = Boolean(GOOGLE_WEB_CLIENT_ID) && typeof window !== 'undefined'

export class GoogleSignInError extends Error {}

const RESULT_KEY = 'twotickets_google_result'
// Long enough to pick an account and type a password; after this the button works again.
const WAIT_MS = 5 * 60_000

type GoogleResult = { type: 'twotickets-google'; state: string; idToken: string; error: string }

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

let pending: Promise<string | null> | null = null

/** Opens Google's sign-in in a pop-up. Returns the ID token, or null if the member closed it. */
export function getGoogleIdToken(): Promise<string | null> {
  if (!googleEnabled) return Promise.reject(new GoogleSignInError('Google sign-in isn’t available here yet.'))
  if (pending) return pending

  const state = randomString()
  const nonce = randomString()
  const redirectUri = `${window.location.origin}${basePath()}/google-callback.html`
  const url =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: GOOGLE_WEB_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'id_token',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
      nonce
    }).toString()

  try {
    localStorage.removeItem(RESULT_KEY)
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
      if (result.error) {
        // access_denied: the member backed out on Google's page.
        if (result.error === 'access_denied') return finish(null)
        return finish(null, new GoogleSignInError('Could not sign in with Google. Try again.'))
      }
      if (!result.idToken || tokenNonce(result.idToken) !== nonce) {
        return finish(null, new GoogleSignInError('Google didn’t confirm your account. Try again.'))
      }
      finish(result.idToken)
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
    // The pop-up closed without an answer: the member backed out. Some browsers hide whether a pop-up on
    // another site is closed, so this also checks storage, and the timeout below ends the wait for good.
    const poll = setInterval(() => {
      readStored()
      let closed = false
      try {
        closed = popup.closed
      } catch {
        closed = false
      }
      if (closed) setTimeout(() => (readStored(), finish(null)), 800)
    }, 600)
    const timeout = setTimeout(() => finish(null), WAIT_MS)
  })
  return pending
}

/** Nothing is kept in the browser by Google sign-in here, so there's nothing to forget. */
export async function forgetGoogleAccount() {}
