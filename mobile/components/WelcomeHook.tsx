import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native'
import { colors, fonts, radii } from '../lib/theme'

// The second welcome screen: the hook, as a quick back-and-forth about two films, one bubble at a time.
const LINES: { who: 'a' | 'b'; text: string }[] = [
  { who: 'a', text: 'You didn’t like Before Sunrise?' },
  { who: 'b', text: 'No.' },
  { who: 'a', text: 'What about Kumbalangi Nights?' },
  { who: 'b', text: 'Watched it twice.' }
]
const STEP_MS = 900

function Bubble({ who, text, shown, still }: { who: 'a' | 'b'; text: string; shown: boolean; still: boolean }) {
  const [t] = useState(() => new Animated.Value(still ? 1 : 0))
  useEffect(() => {
    if (still) {
      t.setValue(shown ? 1 : 0)
      return
    }
    if (!shown) {
      t.setValue(0)
      return
    }
    Animated.timing(t, { toValue: 1, duration: 320, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }).start()
  }, [shown, still, t])
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [14, 0] })
  const scale = t.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] })
  return (
    <Animated.View
      style={[styles.bubble, who === 'a' ? styles.left : styles.right, { opacity: t, transform: [{ translateY }, { scale }] }]}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
    >
      <Text style={[styles.bubbleText, who === 'b' && styles.rightText]}>{text}</Text>
    </Animated.View>
  )
}

export function WelcomeHook({ still }: { still: boolean }) {
  const [count, setCount] = useState(still ? LINES.length : 0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  const play = () => {
    if (timer.current) clearInterval(timer.current)
    if (still) {
      setCount(LINES.length)
      return
    }
    setCount(0)
    timer.current = setInterval(() => {
      setCount((n) => {
        if (n + 1 >= LINES.length && timer.current) clearInterval(timer.current)
        return Math.min(LINES.length, n + 1)
      })
    }, STEP_MS)
  }

  useEffect(() => {
    play()
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
    // Plays once on arrival; "Play it again" restarts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still])

  return (
    <View style={styles.wrap}>
      <Text style={styles.hook} accessibilityRole="header">
        Find your <Text style={styles.accent}>movie half</Text>.
      </Text>
      <View style={styles.chat} accessibilityLiveRegion="polite">
        {LINES.map((line, i) => (
          <Bubble key={line.text} who={line.who} text={line.text} shown={i < count} still={still} />
        ))}
      </View>
      <Text style={styles.sub}>Rate a few films a day. We find the people whose taste fits yours, the loves and the hates.</Text>
      {!still && (
        <Pressable onPress={play} accessibilityRole="button" hitSlop={8} style={styles.replay}>
          <Text style={styles.replayText}>Play it again</Text>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  hook: { fontFamily: fonts.fun, fontSize: 40, lineHeight: 44, color: colors.text, letterSpacing: -0.5 },
  accent: { color: colors.lime },
  chat: { gap: 8, minHeight: 200 },
  bubble: { maxWidth: '78%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: radii.lg },
  left: { alignSelf: 'flex-start', backgroundColor: colors.cardHigh, borderBottomLeftRadius: 6 },
  right: { alignSelf: 'flex-end', backgroundColor: colors.lime, borderBottomRightRadius: 6 },
  bubbleText: { fontFamily: fonts.body, fontSize: 16, color: colors.text },
  rightText: { color: colors.onLime },
  sub: { fontFamily: fonts.body, color: colors.muted, fontSize: 15, lineHeight: 22 },
  replay: { alignSelf: 'flex-start' },
  replayText: { color: colors.muted, fontSize: 13, textDecorationLine: 'underline' }
})
