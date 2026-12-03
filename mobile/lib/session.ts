import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

// The saved sign-in: the access and refresh tokens stored together, so they never disagree.
const SESSION_KEY = 'twotickets_session'

async function readSession(): Promise<{ accessToken: string; refreshToken: string | null } | null> {
  const raw = await secureStorage.getItem(SESSION_KEY)
  return raw ? JSON.parse(raw) : null
}

// SecureStore (Keychain / Keystore) on iOS and Android; it has no web implementation, so the web
// preview (`npx expo start --web`) falls back to localStorage.
export const secureStorage = {
  getItem: (key: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(key, value)) : SecureStore.setItemAsync(key, value),
  removeItem: (key: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(key)) : SecureStore.deleteItemAsync(key)
}

export async function getAccessToken() {
  return (await readSession())?.accessToken ?? null
}

export async function getRefreshToken() {
  return (await readSession())?.refreshToken ?? null
}

export async function saveTokens(accessToken: string, refreshToken?: string | null) {
  await secureStorage.setItem(SESSION_KEY, JSON.stringify({ accessToken, refreshToken: refreshToken ?? null }))
}

export async function clearTokens() {
  await secureStorage.removeItem(SESSION_KEY)
}
