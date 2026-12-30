import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform } from 'react-native'
import { ApiError, apiFetch, endSession, onSessionExpired } from './api'
import { forgetAccountOnPhone } from './accountOnPhone'
import type { AppleSignIn } from './appleAuth'
import { googleCredentials } from './googleAuth'
import { finishLeftSession, forgetLeftSession, keepLeftSession } from './leftSession'
import { getRegisteredPushToken, registerDevicePushToken } from './push'
import { clearTokens, getAccessToken, getRefreshToken, saveTokens } from './session'
import type { PlatformStatus, User } from './types'
import { refreshWatchlist, setWatchOwner } from './watchlist'

type AuthContextValue = {
  user: User | null
  token: string | null
  platform: PlatformStatus | null
  ready: boolean
  // Set when a saved session exists but the server could not be reached; the UI offers a retry.
  offline: boolean
  retryRestore: () => Promise<void>
  setSession: (
    token: string,
    user: User,
    platform?: PlatformStatus | null,
    refreshToken?: string | null
  ) => Promise<void>
  refreshUser: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

// Signing in never waits on or fails because of notifications, but a failure is logged (adb logcat) instead of
// vanishing: build 10 lost every Android push this way without a trace.
function pushFailed(err: unknown) {
  console.warn('[push] could not register this phone for notifications:', err instanceof Error ? err.message : err)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [platform, setPlatform] = useState<PlatformStatus | null>(null)
  const [ready, setReady] = useState(false)
  const [offline, setOffline] = useState(false)

  const restore = useCallback(async () => {
    setOffline(false)
    try {
      const stored = await getAccessToken()
      if (!stored) {
        finishLeftSession()
        return
      }
      const data = await apiFetch<{ user: User; platform: PlatformStatus }>('/auth/me', {}, stored)
      setToken((await getAccessToken()) ?? stored)
      setUser(data.user)
      setPlatform(data.platform)
      registerDevicePushToken(stored).catch(pushFailed)
    } catch (err) {
      // Only drop the saved session when the server rejects it, never because the phone is offline.
      if (err instanceof ApiError && (err.status === 401 || err.status === 404)) await clearTokens()
      else setOffline(true)
    } finally {
      setReady(true)
    }
  }, [])

  useEffect(() => {
    restore()
  }, [restore])

  // The server turned down the saved session (expired or signed out elsewhere): the tokens are already
  // cleared, so drop the signed-in state too. The app's screens close and the welcome screen shows.
  useEffect(() => {
    onSessionExpired(() => {
      forgetAccountOnPhone()
      setToken(null)
      setUser(null)
      setPlatform(null)
    })
    return () => onSessionExpired(null)
  }, [])

  // The watchlist belongs to whoever is signed in; switching accounts starts from an empty list.
  // Load it straight away so bookmarks on Today and Explore show saved films from the first screen.
  useEffect(() => {
    setWatchOwner(user?.id ?? null)
    if (user?.id) refreshWatchlist().catch(() => null)
  }, [user?.id])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      platform,
      ready,
      offline,
      retryRestore: restore,
      async setSession(nextToken, nextUser, nextPlatform = null, refreshToken = null) {
        await saveTokens(nextToken, refreshToken)
        setToken(nextToken)
        setUser(nextUser)
        if (nextPlatform) setPlatform(nextPlatform)
        forgetLeftSession()
          .then(() => registerDevicePushToken(nextToken))
          .catch(pushFailed)
      },
      async refreshUser() {
        if (!token) return
        const data = await apiFetch<{ user: User; platform: PlatformStatus }>('/auth/me', {}, token)
        setUser(data.user)
        setPlatform(data.platform)
      },
      async signOut() {
        const left = { accessToken: await getAccessToken(), refreshToken: await getRefreshToken(), pushToken: await getRegisteredPushToken() }
        const told = !(left.refreshToken || left.pushToken) || (await endSession(left.refreshToken, left.pushToken))
        // No answer: the phone's notifications would go on, so the server is told when the app opens next.
        // (A browser's end at once, below, so no sign-in is kept there for it.)
        if (!told && left.pushToken && Platform.OS !== 'web') await keepLeftSession(left).catch(() => null)
        await clearTokens()
        await forgetAccountOnPhone()
        setToken(null)
        setUser(null)
        setPlatform(null)
      }
    }),
    [user, token, platform, ready, offline, restore]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export async function login(email: string, password: string) {
  return apiFetch<{ token: string; refreshToken: string; user: User; platform: PlatformStatus }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  })
}

type SessionResponse = { token: string; refreshToken: string; user: User; platform: PlatformStatus }

/** Sign in with a Google ID token; with the signup wizard's answers, creates the account if there is none. */
export async function googleSignIn(idToken: string, profile?: Record<string, unknown>) {
  return apiFetch<SessionResponse & { isNew?: boolean }>('/auth/google', { method: 'POST', body: JSON.stringify({ ...googleCredentials(idToken), ...(profile ? { profile } : {}) }) })
}

/** The same with what Apple's sheet answered (lib/appleAuth.ios.ts). */
export async function appleSignIn({ idToken, secret }: AppleSignIn, profile?: Record<string, unknown>) {
  return apiFetch<SessionResponse & { isNew?: boolean }>('/auth/apple', { method: 'POST', body: JSON.stringify({ idToken, secret, ...(profile ? { profile } : {}) }) })
}

export async function signup(payload: Record<string, unknown>) {
  return apiFetch<{ token: string; refreshToken: string; user: User; platform: PlatformStatus }>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload)
  })
}
