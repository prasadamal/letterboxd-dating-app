import { HeaderHeightContext } from 'expo-router/react-navigation'
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, type ScrollViewProps, type StyleProp, type View, type ViewStyle } from 'react-native'

// Typing stays visible. Android apps draw edge to edge now, so the window no longer gets shorter when the
// keyboard opens (docs.expo.dev/guides/keyboard-handling): a screen that does nothing about it keeps its text
// box, and the button below it, behind the keyboard. Every screen with a text box uses one of these two
// (tests/keyboard.test.cjs checks that). In a browser they do nothing: public/index.html and
// lib/webPolyfills.web.ts look after the web version.

/**
 * For a screen with something at the bottom (a chat's message box, a Save button): the whole screen ends
 * where the keyboard starts. Inside a Modal pass offset={0}, because a Modal covers the navigation bar.
 * If text boxes are in a part of it that scrolls, that part is a RoomScroll.
 */
export function KeyboardRoom({ children, style, offset }: { children: ReactNode; style?: StyleProp<ViewStyle>; offset?: number }) {
  const header = useContext(HeaderHeightContext) ?? 0
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset ?? header} style={[styles.fill, style]}>
      {children}
    </KeyboardAvoidingView>
  )
}

const GAP = 16

/**
 * How far down a page has to be scrolled for a box in it to be in sight, or null when it is well where it is. `room` is the
 * height that shows. `grew`: the box got another line while being typed in, so the page moves on by that much at most and
 * the line being typed stays where it was, also in a text longer than the room.
 */
export function scrollToShow({ top, height, offset, room, grew }: { top: number; height: number; offset: number; room: number; grew?: number }): number | null {
  const below = top + height + GAP - (offset + room)
  if (grew !== undefined) return below > 0 && grew > 0 ? offset + Math.min(below, grew) : null
  if (below > 0) {
    const to = Math.min(top - GAP, offset + below)
    return to > offset ? to : null
  }
  return top < offset && height + GAP <= room ? Math.max(0, top - GAP) : null
}

// These have a use here already.
type PageScrollProps = Omit<ScrollViewProps, 'onScroll' | 'onLayout' | 'onContentSizeChange' | 'onFocus'> & {
  /** For a page that scrolls itself, such as to its top (lib/useTopOnTab.ts). */
  page?: RefObject<ScrollView | null>
}

/**
 * Scrolls to the box being typed in, on the iPhone. Android does so by itself once there is less room. The iPhone doesn't
 * (under "Report", half of the box lay behind the keyboard), or only as far as the first line of it (a note in the diary).
 * `under`: the page goes on underneath the keyboard, so that much of it doesn't show.
 */
function TypingScroll({ children, under = false, page, ...props }: PageScrollProps & { under?: boolean }) {
  const own = useRef<ScrollView>(null)
  const scroll = page ?? own
  const content = useRef<View>(null)
  const at = useRef({ offset: 0, height: 0, length: 0, keyboard: 0 })
  const show = useCallback((grew?: number) => {
    const box = TextInput.State.currentlyFocusedInput()
    if (!box || !content.current) return
    box.measureLayout(
      content.current,
      (_left, top, _width, height) => {
        const { offset, height: room, keyboard } = at.current
        const y = scrollToShow({ top, height, offset, room: under ? room - keyboard : room, grew })
        if (y !== null) scroll.current?.scrollTo({ y, animated: grew === undefined })
      },
      () => {} // a box somewhere else
    )
  }, [under, scroll])
  const ios = Platform.OS === 'ios'
  useEffect(() => {
    if (!ios) return
    const opened = Keyboard.addListener('keyboardDidShow', (e) => {
      at.current.keyboard = e.endCoordinates.height
      show()
    })
    return () => opened.remove()
  }, [ios, show])
  const follow: ScrollViewProps = {
    scrollEventThrottle: 16,
    onScroll: (e) => { at.current.offset = e.nativeEvent.contentOffset.y },
    onLayout: (e) => { at.current.height = e.nativeEvent.layout.height },
    onContentSizeChange: (_width, length) => {
      const grew = length - at.current.length
      at.current.length = length
      if (Keyboard.isVisible()) show(grew)
    },
    // From one box to the next, with the keyboard up all along.
    onFocus: () => { if (Keyboard.isVisible()) show() }
  }
  return (
    <ScrollView ref={scroll} innerViewRef={content as RefObject<View>} keyboardShouldPersistTaps="handled" {...(ios ? follow : {})} {...props}>
      {children}
    </ScrollView>
  )
}

/** The part of a KeyboardRoom that scrolls. Takes ScrollView's props. */
export function RoomScroll(props: PageScrollProps) {
  return <TypingScroll {...props} />
}

/** For a page that scrolls: the box being typed in moves above the keyboard. Takes ScrollView's props. */
export function FormScroll({ children, ...props }: PageScrollProps) {
  const header = useContext(HeaderHeightContext) ?? 0
  return (
    // The iPhone keeps the page as it is and lets it scroll further (automaticallyAdjustKeyboardInsets). On Android the page
    // is made to end at the keyboard.
    <KeyboardAvoidingView enabled={Platform.OS === 'android'} behavior="padding" keyboardVerticalOffset={header} style={styles.fill}>
      <TypingScroll under automaticallyAdjustKeyboardInsets {...props}>
        {children}
      </TypingScroll>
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
