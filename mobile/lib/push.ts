import * as Notifications from 'expo-notifications'
import Constants from 'expo-constants'
import { getAccessToken, secureStorage } from './session'
import { Platform } from 'react-native'
import { apiFetch } from './api'
import { endWebPush, webPushToken } from './webPush'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true
  })
})

// The device's push token as last registered, so signing out can unregister it.
const PUSH_TOKEN_KEY = 'twotickets_push_token'

export async function getRegisteredPushToken() {
  return secureStorage.getItem(PUSH_TOKEN_KEY)
}

export async function clearRegisteredPushToken() {
  await secureStorage.removeItem(PUSH_TOKEN_KEY)
  // A browser's address can be ended here and now, also without a connection.
  if (Platform.OS === 'web') await endWebPush()
}

export async function registerDevicePushToken(accessToken: string) {
  if (Platform.OS === 'web') {
    // Only where someone switched them on (components/NotificationsCard.tsx).
    const address = await webPushToken(async () => (await apiFetch<{ publicKey: string }>('/notifications/web-key', {}, accessToken)).publicKey)
    if (address) await register(address, 'web', accessToken)
    return
  }

  // Push tokens are scoped to the EAS project; without one (before `eas init`) there is nothing to register.
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId
  if (!projectId) return

  if (Platform.OS === 'android') {
    // Without Firebase's google-services.json in the build (app.config.js), Android can't give a push token:
    // don't ask for permission that can't be used.
    if (Constants.expoConfig?.extra?.androidPush !== true) return
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Matches and messages',
      importance: Notifications.AndroidImportance.HIGH
    })
  }

  const permissions = await Notifications.getPermissionsAsync()
  const status =
    permissions.status === 'granted' ? permissions.status : (await Notifications.requestPermissionsAsync()).status

  if (status !== 'granted') return

  const { data: pushToken } = await Notifications.getExpoPushTokenAsync({ projectId })
  await register(pushToken, Platform.OS === 'ios' ? 'ios' : 'android', accessToken)
}

async function register(pushToken: string, platform: 'ios' | 'android' | 'web', accessToken: string) {
  // The question about notifications can stay open for minutes. Someone who signed out meanwhile gets none here.
  if (!(await getAccessToken())) return
  // Noted before the server knows it, so that signing out in between can take it back.
  await secureStorage.setItem(PUSH_TOKEN_KEY, pushToken)

  await apiFetch('/notifications/register', {
    method: 'POST',
    body: JSON.stringify({ token: pushToken, platform })
  }, accessToken)

  // Signed out while that was on its way: the server may have heard the sign-out first and then this.
  if (await getAccessToken()) return
  await clearRegisteredPushToken()
  await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ pushToken }) }, accessToken)
}
