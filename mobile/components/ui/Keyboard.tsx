import { HeaderHeightContext } from 'expo-router/react-navigation'
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native'

// Typing stays visible. Android apps draw edge to edge now, so the window no longer gets shorter when the
// keyboard opens (docs.expo.dev/guides/keyboard-handling): a screen that does nothing about it keeps its text
// box, and the button below it, behind the keyboard. Every screen with a text box uses one of these two
// (tests/keyboard.test.cjs checks that). In a browser they do nothing: public/index.html and
// lib/webPolyfills.web.ts look after the web version.

/**
 * For a screen with something at the bottom (a chat's message box, a Save button): the whole screen ends
 * where the keyboard starts. Inside a Modal pass offset={0}, because a Modal covers the navigation bar.
 */
export function KeyboardRoom({ children, style, offset }: { children: ReactNode; style?: StyleProp<ViewStyle>; offset?: number }) {
  const header = useContext(HeaderHeightContext) ?? 0
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset ?? header} style={[styles.fill, style]}>
      {children}
    </KeyboardAvoidingView>
  )
}

/** For a page that scrolls: the box being typed in moves above the keyboard. Takes ScrollView's props. */
export function FormScroll({ children, ...props }: ScrollViewProps) {
  const header = useContext(HeaderHeightContext) ?? 0
  return (
    // iPhone scrolls to the box by itself (automaticallyAdjustKeyboardInsets). Android does once the page is
    // shorter, so it is made to end at the keyboard.
    <KeyboardAvoidingView enabled={Platform.OS === 'android'} behavior="padding" keyboardVerticalOffset={header} style={styles.fill}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets {...props}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

/**
 * Opens a window with a text box of its own once the keyboard of the page below is gone. On Android 10 and older a window
 * that takes over an open keyboard never hears of it and stays as tall as the screen: the film search, opened over a
 * profile being typed in, had "Cancel" and half of its films behind the keyboard.
 */
export function onceKeyboardIsGone(open: () => void) {
  if (Platform.OS !== 'android' || !Keyboard.isVisible()) return open()
  const go = () => {
    hidden.remove()
    clearTimeout(timer)
    open()
  }
  const hidden = Keyboard.addListener('keyboardDidHide', go)
  // A phone that never says so mustn't keep the window shut.
  const timer = setTimeout(go, 500)
  Keyboard.dismiss()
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
