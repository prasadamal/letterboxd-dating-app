import { useMemo, useRef } from 'react'
import { Keyboard, Platform } from 'react-native'

/**
 * For a list under a search box: dragging it closes the keyboard. In a browser "on-drag" counts every scroll, also when the
 * list only got shorter: the keyboard closed while somebody typed, and the rest of the word was lost. There only a scroll
 * with a finger on the list counts.
 */
export function useDragClosesKeyboard() {
  const finger = useRef(false)
  return useMemo(() => {
    if (Platform.OS !== 'web') return { keyboardDismissMode: 'on-drag' as const }
    const up = () => void (finger.current = false)
    return {
      onTouchStart: () => void (finger.current = true),
      onTouchEnd: up,
      onTouchCancel: up,
      onScroll: (): void => {
        if (finger.current) Keyboard.dismiss()
      }
    }
  }, [])
}
