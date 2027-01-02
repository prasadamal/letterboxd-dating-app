import { isGoogleReturn, noteGoogleReturn, reopenFromGoogle } from '../lib/googleBrowser'
import { linkWasOpened } from '../lib/oldLink'
import { safeSystemPath, withoutWebsite } from '../lib/safeLink'

const SCREEN = { login: '/welcome', signup: '/signup', connect: '/settings' } as const

// Links that open the phone app, before they become a screen. The one with Google's answer (lib/googleBrowser.ts) is
// not a screen: the page that asked is still open and takes it. If Android had closed the app meanwhile, that page
// opens again and carries on. Must never throw: the app would not open.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): Promise<string | null> | string | null {
  if (initial && linkWasOpened()) return '/'
  if (!isGoogleReturn(path)) {
    const screen = withoutWebsite(path)
    // "Play today's ten: ariyoo.app/twotickets" names no screen: an app that is open already stays where it is.
    if (!initial && screen !== path && /^\/(?:[?#]|$)/.test(screen)) return null
    return safeSystemPath(screen)
  }
  if (initial) return reopenFromGoogle(path).then((purpose) => (purpose ? SCREEN[purpose] : '/')).catch(() => '/')
  try {
    noteGoogleReturn(path)
  } catch {
    // not readable: the page that asked says Google closed
  }
  return null
}
