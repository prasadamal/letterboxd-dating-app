import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

// Small, consistent haptics. Never throws (some Android devices have no vibrator).
const enabled = Platform.OS === 'ios' || Platform.OS === 'android'
// Web version: a short buzz in Android's browsers. An iPhone's browser has none, and a computer does nothing with it.
const buzz = (pattern: number | number[]) => {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern)
}

export const haptic = {
  tap: () => (enabled ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null) : buzz(8)),
  swipe: () => (enabled ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => null) : buzz(14)),
  select: () => (enabled ? Haptics.selectionAsync().catch(() => null) : buzz(6)),
  success: () => (enabled ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => null) : buzz([14, 60, 24])),
  warning: () => (enabled ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => null) : buzz([24, 60, 14]))
}
