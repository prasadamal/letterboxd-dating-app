import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { WelcomeHook } from '../components/WelcomeHook'
import { FromAriyoo, Poster } from '../components/ui'
import { haptic } from '../lib/haptics'
import { useScreenSize } from '../lib/screenSize'
import { colors, fonts } from '../lib/theme'

// Posters as stickers, each with the reaction someone might give it. Positions are for a 390pt-wide screen and a
// 380pt-tall sticker area, and scale with the real one. No sticker or reaction covers another poster's title.
const STICKERS = [
  { film: { id: 2, title: 'Spirited Away', year: 2001, genres: ['Animation'] }, x: -14, y: 52, r: -12, react: '❤️' },
  { film: { id: 12, title: 'La La Land', year: 2016, genres: ['Musical'] }, x: 120, y: 26, r: 6, react: '🍿' },
  { film: { id: 10, title: 'Paddington 2', year: 2017, genres: ['Comedy'] }, x: 262, y: 34, r: -7, react: '😭' },
  { film: { id: 3, title: 'Kumbalangi Nights', year: 2019, genres: ['Drama'] }, x: 40, y: 206, r: 8, react: '🔥' },
  { film: { id: 7, title: 'Before Sunrise', year: 1995, genres: ['Romance'] }, x: 224, y: 222, r: -9, react: '🙈' }
]
const BASE_W = 390
const BASE_H = 380
const STICKER_W = 104
const STICKER_H = 148

function useReduceMotion() {
  const [reduce, setReduce] = useState(false)
  useEffect(() => {
    let live = true
    AccessibilityInfo.isReduceMotionEnabled().then(value => live && setReduce(value)).catch(() => null)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce)
    return () => {
      live = false
      sub.remove()
    }
  }, [])
  return reduce
}

// 0 → 1 → 0 forever, eased, for bobbing and wobbling. Stays at 0 when the person asked for less motion.
function useBob(duration: number, delay: number, still: boolean) {
  const [t] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (still) {
      t.setValue(0)
      return
    }
    const ease = Easing.inOut(Easing.sin)
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration, easing: ease, useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration, easing: ease, useNativeDriver: true })
      ])
    )
    const timer = setTimeout(() => loop.start(), delay)
    return () => {
      clearTimeout(timer)
      loop.stop()
    }
  }, [t, duration, delay, still])
  return t
}

function Sticker({ item, index, scale, offsetX, still }: { item: (typeof STICKERS)[number]; index: number; scale: number; offsetX: number; still: boolean }) {
  const t = useBob(1500 + index * 230, index * 180, still)
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -7 * scale] })
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: [`${item.r}deg`, `${item.r + (index % 2 ? 2.5 : -2.5)}deg`] })
  const w = Math.round(STICKER_W * scale)
  const h = Math.round(STICKER_H * scale)
  const badge = Math.round(44 * scale)
  return (
    <Animated.View style={[styles.sticker, { left: offsetX + item.x * scale, top: item.y * scale, transform: [{ translateY }, { rotate }] }]}>
      <View style={styles.stickerEdge}>
        {/* Too small for a readable title (short screens): the poster's big first letter instead of a broken word. */}
        <Poster film={item.film} width={w} height={h} variant={w < 72 ? 'thumb' : 'full'} style={styles.stickerPoster} />
      </View>
      <View style={[styles.react, { width: badge, height: badge, borderRadius: badge / 2, right: -badge * 0.35, top: -badge * 0.35 }]}>
        <Text style={{ fontSize: Math.round(22 * scale) }}>{item.react}</Text>
      </View>
    </Animated.View>
  )
}

function BouncyMark({ size, still }: { size: number; still: boolean }) {
  const t = useBob(700, 300, still)
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -5] })
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] })
  return (
    <Animated.Image
      source={require('../assets/brand-mark.png')}
      style={{ width: size, height: Math.round(size * (440 / 480)), transform: [{ translateY }, { rotate }] }}
    />
  )
}

// A chunky button that physically presses down: the top layer drops onto its darker base.
function ChunkyButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={() => {
        haptic.tap()
        onPress()
      }}
      style={styles.chunkyBase}
    >
      {({ pressed }) => (
        <View style={[styles.chunkyTop, { transform: [{ translateY: pressed ? 0 : -6 }] }]}>
          <Text style={styles.chunkyText}>{title}</Text>
        </View>
      )}
    </Pressable>
  )
}

export default function Welcome() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useScreenSize()
  const still = useReduceMotion()
  // The stickers take whatever height the text leaves, so nothing overlaps on short screens.
  const [area, setArea] = useState(0)
  const scale = Math.min(width / BASE_W, area / BASE_H)
  const offsetX = (width - BASE_W * scale) / 2
  const heroSize = Math.round(Math.min(44, width * 0.105))
  // After the first screen, the hook: a short film back-and-forth, then on to sign-up.
  const [hook, setHook] = useState(false)

  if (hook) {
    return (
      <View style={[styles.screen, styles.hookScreen, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.logoRow} accessible accessibilityRole="header" accessibilityLabel="TwoTickets">
          <BouncyMark size={40} still={still} />
          <Text style={[styles.logo, { fontSize: 24 }]}>twotickets</Text>
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <WelcomeHook still={still} />
        </View>
        <ChunkyButton title="Continue" onPress={() => router.push('/signup')} />
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setHook(false)} style={styles.ghost} hitSlop={8}>
          <Text style={styles.ghostText}>Back</Text>
        </Pressable>
      </View>
    )
  }

  return (
    <View style={styles.screen}>
      <View
        style={[styles.stickers, { marginTop: insets.top }]}
        onLayout={event => setArea(Math.round(event.nativeEvent.layout.height))}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {area > 0 &&
          STICKERS.map((item, index) => <Sticker key={item.film.id} item={item} index={index} scale={scale} offsetX={offsetX} still={still} />)}
      </View>

      <View style={[styles.content, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.logoRow} accessible accessibilityRole="header" accessibilityLabel="TwoTickets">
          <BouncyMark size={56} still={still} />
          <Text style={styles.logo}>twotickets</Text>
        </View>
        <View>
          <Text style={[styles.hero, { fontSize: heroSize, lineHeight: Math.round(heroSize * 1.06) }]}>Swipe films.</Text>
          <View style={styles.accentWrap}>
            <Text style={[styles.hero, styles.heroAccent, { fontSize: heroSize, lineHeight: Math.round(heroSize * 1.06) }]}>Find your people.</Text>
            <Image source={require('../assets/squiggle.png')} style={styles.squiggle} resizeMode="stretch" />
          </View>
        </View>
        <Text style={styles.sub}>
          Build your taste profile one film at a time. The people worth meeting, maybe even the one, love the same films you do. 🍿
        </Text>
        {/* How it works, in one glance: plain words, not pills, so nothing here looks like a button that does nothing. */}
        <Text style={styles.how}>Swipe right if you loved a film, left if you didn’t, up if you haven’t seen it.</Text>
        <ChunkyButton title="Let’s go!" onPress={() => setHook(true)} />
        <Pressable accessibilityRole="button" accessibilityLabel="Log in" onPress={() => router.push('/login')} style={styles.ghost} hitSlop={8}>
          <Text style={styles.ghostText}>Log in</Text>
        </Pressable>
        <FromAriyoo />
      </View>
    </View>
  )
}

const CREAM = colors.text

const styles = StyleSheet.create({
  // Posters lean past the edges: cut them there, so a browser page never gets wider than the screen.
  screen: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  stickers: { flex: 1, overflow: 'visible' },
  sticker: { position: 'absolute' },
  stickerEdge: {
    borderWidth: 4,
    borderColor: CREAM,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: CREAM,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6
  },
  stickerPoster: { borderRadius: 16, padding: 10 },
  react: { position: 'absolute', backgroundColor: CREAM, borderWidth: 3, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center', elevation: 8 },
  content: { paddingHorizontal: 24, gap: 14 },
  hookScreen: { paddingHorizontal: 24, gap: 14 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  logo: { fontFamily: fonts.fun, fontSize: 30, color: colors.text, letterSpacing: -0.5 },
  hero: { fontFamily: fonts.fun, color: colors.text, letterSpacing: -0.5 },
  accentWrap: { alignSelf: 'flex-start', paddingBottom: 6 },
  heroAccent: { color: colors.lime },
  squiggle: { position: 'absolute', left: 0, bottom: -2, width: '100%', height: 10 },
  sub: { fontFamily: fonts.body, color: colors.muted, fontSize: 15, lineHeight: 22 },
  how: { fontFamily: fonts.body, color: colors.faint, fontSize: 13, lineHeight: 18 },
  chunkyBase: { height: 60, borderRadius: 22, backgroundColor: '#B9442F', marginTop: 6 },
  chunkyTop: { height: 60, borderRadius: 22, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  chunkyText: { fontFamily: fonts.fun, fontSize: 21, color: colors.onLime },
  ghost: { alignItems: 'center', paddingVertical: 6 },
  ghostText: { fontFamily: fonts.funSemi, fontSize: 17, color: colors.text }
})
