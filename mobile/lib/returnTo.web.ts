// Web version: a link to a screen that needs a sign-in (a chat, a film comparison, Settings…) opened while
// signed out goes to the welcome screen. Remember where it pointed, so logging in opens it.
const KEY = 'twotickets_return_to'
const SESSION_KEY = 'twotickets_session'
// Screens anyone can open; every other screen needs a sign-in.
const OPEN = new Set(['', '/', '/welcome', '/try', '/login', '/signup', '/google-callback.html', '/c', '/card', '/top10'])
// Shared links (a taste card, a friend's challenge) open for everyone, so there is nothing to come back to.
const SHARED = /^\/(taste|c)\//

function base() {
  return (process.env.EXPO_PUBLIC_WEB_BASE_URL || '').replace(/\/$/, '')
}

/** Called once when the app starts: keeps the address if it needs a sign-in and nobody is signed in. */
export function rememberDestination() {
  try {
    if (typeof window === 'undefined' || localStorage.getItem(SESSION_KEY)) return
    const prefix = base()
    const path = window.location.pathname.startsWith(prefix) ? window.location.pathname.slice(prefix.length) : window.location.pathname
    const clean = path.replace(/\/$/, '')
    if (OPEN.has(clean) || SHARED.test(clean) || !/^\/[A-Za-z0-9/_-]+$/.test(clean)) return
    sessionStorage.setItem(KEY, clean + window.location.search)
  } catch {
    // storage off: logging in opens Today
  }
}

/** The remembered screen (an in-app address like /chat/abc); null when there is none. */
export function rememberedDestination(): string | null {
  try {
    const value = sessionStorage.getItem(KEY)
    return value && value.startsWith('/') && !value.startsWith('//') ? value : null
  } catch {
    return null
  }
}

/** The same, once. */
export function takeDestination(): string | null {
  const value = rememberedDestination()
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // storage off: nothing was kept
  }
  return value
}
