import { HeaderHeightContext } from 'expo-router/react-navigation'
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, type LayoutChangeEvent, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native'
import { roomForKeyboard } from '../../lib/keyboardRoom'

// Typing stays visible. Android apps draw edge to edge now, so the window no longer gets shorter when the
// keyboard opens (docs.expo.dev/guides/keyboard-handling): a screen that does nothing about it keeps its text
// box, and the button below it, behind the keyboard. Every screen with a text box uses one of these two
// (tests/keyboard.test.cjs checks that). In a browser they do nothing: public/index.html and
// lib/webPolyfills.web.ts look after the web version.

/**
 * KeyboardAvoidingView only hears of a keyboard that opens after it. A window or page that opens while the keyboard is
 * already up (the film search, over a profile being typed in) makes the room here, until the phone's next word about
 * the keyboard. Only for Android 10 and older: newer ones report the keyboard again at once, Android 9 didn't, and the
 * keyboard covered "Cancel" and the lower half of the films.
 */
function useKeyboardFromBefore(offset: number) {
  const [top, setTop] = useState(() => (Platform.OS === 'android' && Number(Platform.Version) < 30 ? Keyboard.metrics()?.screenY : undefined))
  const [bottom, setBottom] = useState(0)
  useEffect(() => {
    if (top === undefined) return
    const heard = () => setTop(undefined)
    const show = Keyboard.addListener('keyboardDidShow', heard)
    const hide = Keyboard.addListener('keyboardDidHide', heard)
    return () => {
      show.remove()
      hide.remove()
    }
  }, [top])
  if (top === undefined) return {}
  return {
    style: { marginBottom: roomForKeyboard(bottom, top, offset) },
    onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => setBottom((was) => Math.max(was, layout.y + layout.height))
  }
}

/**
 * For a screen with something at the bottom (a chat's message box, a Save button): the whole screen ends
 * where the keyboard starts. Inside a Modal pass offset={0}, because a Modal covers the navigation bar.
 */
export function KeyboardRoom({ children, style, offset }: { children: ReactNode; style?: StyleProp<ViewStyle>; offset?: number }) {
  const header = useContext(HeaderHeightContext) ?? 0
  const before = useKeyboardFromBefore(offset ?? header)
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset ?? header} style={[styles.fill, style, before.style]} onLayout={before.onLayout}>
      {children}
    </KeyboardAvoidingView>
  )
}

/** For a page that scrolls: the box being typed in moves above the keyboard. Takes ScrollView's props. */
export function FormScroll({ children, ...props }: ScrollViewProps) {
  const header = useContext(HeaderHeightContext) ?? 0
  const before = useKeyboardFromBefore(header)
  return (
    // iPhone scrolls to the box by itself (automaticallyAdjustKeyboardInsets). Android does once the page is
    // shorter, so it is made to end at the keyboard.
    <KeyboardAvoidingView enabled={Platform.OS === 'android'} behavior="padding" keyboardVerticalOffset={header} style={[styles.fill, before.style]} onLayout={before.onLayout}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets {...props}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

/** True while the phone's keyboard is up: a bottom bar then needs no room for the system's navigation bar. */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const ios = Platform.OS === 'ios'
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true))
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return open
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
