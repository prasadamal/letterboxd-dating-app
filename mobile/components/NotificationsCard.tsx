import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'
import { useAuth } from '../lib/auth'
import { apiFetch } from '../lib/api'
import { haptic } from '../lib/haptics'
import { installCardDismissed, useInstallHelp } from '../lib/installApp'
import { clearRegisteredPushToken, getRegisteredPushToken, registerDevicePushToken } from '../lib/push'
import { colors, type } from '../lib/theme'
import { askForWebPush, stopWantingWebPush, webPushState, type WebPushState } from '../lib/webPush'
import { cardPutAway, putCardAway } from '../lib/webCards'
import { Button, Card } from './ui'

const CARD = 'twotickets_notifications_card_dismissed'

/**
 * Web version only: notifications about matches and messages. A browser may ask only at a tap, so there is a button.
 * - "today": a card that can be put away for good; it waits until the one about the Home Screen is done with.
 * - "settings": always there, also to switch them off.
 */
export function NotificationsCard({ place }: { place: 'today' | 'settings' }) {
  const { token } = useAuth()
  const install = useInstallHelp()
  const [state, setState] = useState<WebPushState>(() => webPushState())
  const [hidden, setHidden] = useState(() => place === 'today' && cardPutAway(CARD))
  const [busy, setBusy] = useState(false)
  // Coming back from the browser's settings, or from Settings to Today.
  useFocusEffect(useCallback(() => setState(webPushState()), []))

  if (state === 'none' || hidden) return null
  if (place === 'today' && (state !== 'off' || (install && !installCardDismissed()))) return null

  async function turnOn() {
    if (busy) return
    setBusy(true)
    try {
      if (!(await askForWebPush())) return
      await registerDevicePushToken(token ?? '')
      if (!(await getRegisteredPushToken())) throw new Error('This browser gave no address for notifications.')
      haptic.success()
    } catch {
      stopWantingWebPush()
      Alert.alert('Notifications are not on yet', 'This browser or your connection didn’t let us switch them on. Try again in a moment.')
    } finally {
      setState(webPushState())
      setBusy(false)
    }
  }
  async function turnOff() {
    if (busy) return
    setBusy(true)
    try {
      const pushToken = await getRegisteredPushToken()
      stopWantingWebPush()
      // This browser's address ends here, so nothing arrives even when the server can't be told now.
      await clearRegisteredPushToken().catch(() => undefined)
      if (pushToken) await apiFetch('/notifications/unregister', { method: 'POST', body: JSON.stringify({ token: pushToken }) }).catch(() => undefined)
    } finally {
      setState(webPushState())
      setBusy(false)
    }
  }

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Ionicons name={state === 'on' ? 'notifications' : 'notifications-outline'} size={24} color={colors.lime} style={styles.icon} />
        <View style={styles.words}>
          <Text style={type.h3}>{state === 'on' ? 'Notifications are on' : 'Hear about matches and messages'}</Text>
          <Text style={type.small}>{WORDS[state]}</Text>
        </View>
        {place === 'today' && (
          <Pressable
            onPress={() => {
              putCardAway(CARD)
              setHidden(true)
            }}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Not now"
          >
            <Ionicons name="close" size={20} color={colors.faint} />
          </Pressable>
        )}
      </View>
      {state === 'off' && <Button title="Turn on notifications" icon="notifications-outline" size="md" loading={busy} onPress={turnOn} />}
      {state === 'on' && <Button title="Turn off here" variant="secondary" size="md" loading={busy} onPress={turnOff} />}
    </Card>
  )
}

const WORDS: Record<WebPushState, string> = {
  on: 'This browser tells you about new matches, messages, friend requests, today’s films and, now and then, news about TwoTickets.',
  off: 'Also when TwoTickets is closed. They never show what a message says.',
  blocked: 'Notifications from TwoTickets are blocked. Allow them in the settings of this browser or phone, then come back here.',
  'home-screen-first': 'On an iPhone this works once TwoTickets is on your Home Screen. Add it there, open it from there, and turn notifications on.',
  none: ''
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  icon: { marginTop: 2 },
  words: { flex: 1, gap: 2 }
})
