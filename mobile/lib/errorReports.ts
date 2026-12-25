import Constants from 'expo-constants'
import { Platform } from 'react-native'
import { API_BASE, API_CONFIGURED, SERVER_REGION } from './api'

// Crash and error reports to our own API (POST /feedback/client-errors), which logs them as client_error
// lines, so problems testers hit are visible without a store console or a third-party service. Only the
// kind, a short message and the top of the stack: no account details (the server masks emails and tokens
// again). At most a few per session, and never one that fails loudly itself.
const MAX_PER_SESSION = 8
let sent = 0
const seen = new Set<string>()
const appVersion = String(Constants.expoConfig?.version || '')

export function reportClientError(kind: string, message: string, extra: { stack?: string; fatal?: boolean; screen?: string } = {}): void {
  if (!API_CONFIGURED || sent >= MAX_PER_SESSION) return
  const key = `${kind}:${message}`.slice(0, 200)
  if (seen.has(key)) return
  seen.add(key)
  sent += 1
  const body = {
    kind: kind.slice(0, 40),
    message: String(message || '').slice(0, 500),
    stack: extra.stack ? extra.stack.slice(0, 2000) : undefined,
    screen: extra.screen?.slice(0, 120),
    fatal: Boolean(extra.fatal),
    appVersion: appVersion.slice(0, 32) || undefined,
    platform: Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web' ? Platform.OS : undefined
  }
  fetch(`${API_BASE}/feedback/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...SERVER_REGION }, body: JSON.stringify(body) }).catch(() => null)
}

let installed = false

/** Reports uncaught errors (the phone's global handler, the browser's error events). Once, at start. */
export function installErrorReports(): void {
  if (installed) return
  installed = true
  const g = globalThis as unknown as {
    ErrorUtils?: { getGlobalHandler: () => (error: Error, fatal?: boolean) => void; setGlobalHandler: (h: (error: Error, fatal?: boolean) => void) => void }
    addEventListener?: (type: string, listener: (event: { error?: unknown; message?: string; reason?: unknown }) => void) => void
  }
  if (g.ErrorUtils) {
    const previous = g.ErrorUtils.getGlobalHandler()
    g.ErrorUtils.setGlobalHandler((error, fatal) => {
      reportClientError('uncaught', error?.message || String(error), { stack: error?.stack, fatal })
      previous(error, fatal)
    })
  } else if (Platform.OS === 'web' && g.addEventListener) {
    g.addEventListener('error', (event) => {
      const error = event.error as Error | undefined
      reportClientError('uncaught', error?.message || event.message || 'error', { stack: error?.stack })
    })
    g.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason as Error | undefined
      reportClientError('unhandled-rejection', reason?.message || String(reason), { stack: reason?.stack })
    })
  }
}
