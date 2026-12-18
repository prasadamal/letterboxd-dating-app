import { secureStorage } from './session'

// The four-direction guide on the first film card: shown until the person answers their first film,
// then never again on this device.
const KEY = 'twotickets_swipe_hint_seen'

export async function swipeHintSeen(): Promise<boolean> {
  try {
    return (await secureStorage.getItem(KEY)) === '1'
  } catch {
    return true
  }
}

export function markSwipeHintSeen(): void {
  secureStorage.setItem(KEY, '1').catch(() => {
    // Not remembered: the guide shows once more next time, nothing else changes.
  })
}
