import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { apiFetch } from './api'
import type { PlatformStatus } from './types'
import { useAuth } from './auth'

// The status changes rarely (Meet people opens), and every question counts towards the server's monthly allowance
// (docs/supabase-function.md). It is also asked for whenever the app comes back to the screen.
const ASK_AGAIN_MS = 5 * 60_000

const PlatformContext = createContext<{
  platform: PlatformStatus | null
  refreshPlatform: () => Promise<void>
} | null>(null)

export function PlatformProvider({ children }: { children: ReactNode }) {
  const { token, platform: withMember } = useAuth()
  // The status, and the session it was asked for: after an account switch the old account's doesn't stay up.
  const [asked, setAsked] = useState<{ token: string | null; status: PlatformStatus } | null>(null)
  // The status comes with the member when the app starts and at sign-in, so nobody is told "nobody sees you until
  // Meet people opens" while the first request here is under way or fails.
  const platform = asked && asked.token === token ? asked.status : withMember

  // Only the newest request may set the status: after an account switch, a slow answer for the old
  // account must not land on top of the new one.
  const latest = useRef(0)
  const refreshPlatform = useCallback(async () => {
    const request = ++latest.current
    const data = token
      ? await apiFetch<PlatformStatus>('/platform/status/me', {}, token)
      : await apiFetch<PlatformStatus>('/platform/status')
    if (request === latest.current) setAsked({ token, status: data })
  }, [token])

  useEffect(() => {
    refreshPlatform().catch(() => null)
    // Poll only while the app is in the foreground; refresh immediately when it comes back.
    let timer: ReturnType<typeof setInterval> | null = setInterval(() => refreshPlatform().catch(() => null), ASK_AGAIN_MS)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshPlatform().catch(() => null)
        if (!timer) timer = setInterval(() => refreshPlatform().catch(() => null), ASK_AGAIN_MS)
      } else if (timer) {
        clearInterval(timer)
        timer = null
      }
    })
    return () => {
      if (timer) clearInterval(timer)
      sub.remove()
    }
  }, [refreshPlatform])

  const value = useMemo(() => ({ platform, refreshPlatform }), [platform, refreshPlatform])
  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>
}

export function usePlatform() {
  const ctx = useContext(PlatformContext)
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider')
  return ctx
}
