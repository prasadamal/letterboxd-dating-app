import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ComingToStores } from '../components/ComingToStores'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { NewVersionLine } from '../components/NewVersionLine'
import { SignInHelp } from '../components/SignInHelp'
import { Button, FromAriyoo, Poster } from '../components/ui'
import { appleEnabled } from '../lib/appleAuth'
import { googleEnabled } from '../lib/googleAuth'
import { useNewVersion } from '../lib/newVersion'
import { useScreenSize } from '../lib/screenSize'
import { colors, fonts } from '../lib/theme'
import { useReduceMotion } from '../lib/useReduceMotion'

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
// Smaller than this the posters are only dots, and their reactions lie on the logo: then the page does without them.
const SMALLEST_SCALE = 0.2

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

export default function Welcome() {
  const insets = useSafeAreaInsets()
  const { width, height } = useScreenSize()
  // iPhone SE and phones like it: everything stays on the page, a little closer together.
  const short = height < 600
  const still = useReduceMotion()
  // The stickers take whatever height the text leaves, so nothing overlaps on short screens.
  const [area, setArea] = useState(0)
  const scale = Math.min(width / BASE_W, area / BASE_H)
  const offsetX = (width - BASE_W * scale) / 2
  const [help, setHelp] = useState(false)
  const newVersion = useNewVersion()
  const router = useRouter()
  const heroSize = Math.round(Math.min(44, width * 0.105))

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {newVersion ? <NewVersionLine style={styles.newVersion} /> : null}
      <View
        style={styles.stickers}
        onLayout={event => setArea(Math.round(event.nativeEvent.layout.height))}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {scale >= SMALLEST_SCALE &&
          STICKERS.map((item, index) => <Sticker key={item.film.id} item={item} index={index} scale={scale} offsetX={offsetX} still={still} />)}
      </View>

      <View style={[styles.content, short && styles.contentShort, { paddingBottom: insets.bottom + (short ? 10 : 20) }]}>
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
        {/* Try first: today's ten without an account. Signing in comes at "See how everyone voted". */}
        <Button title="Swipe today’s films" icon="play" onPress={() => router.push('/try')} />
        {googleEnabled || appleEnabled ? <GoogleSignIn /> : <Text style={styles.sub}>Sign-in isn’t available in this version of the app yet.</Text>}
        <Pressable accessibilityRole="button" onPress={() => setHelp(true)} style={styles.trouble} hitSlop={8}>
          <Text style={styles.troubleText}>Trouble signing in?</Text>
        </Pressable>
        <ComingToStores />
        <FromAriyoo />
        <SignInHelp visible={help} onClose={() => setHelp(false)} />
      </View>
    </View>
  )
}

const CREAM = colors.text

const styles = StyleSheet.create({
  // Posters lean past the edges: cut them there, so a browser page never gets wider than the screen.
  screen: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  newVersion: { marginHorizontal: 24, marginTop: 8 },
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
  contentShort: { gap: 10 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  logo: { fontFamily: fonts.fun, fontSize: 30, color: colors.text, letterSpacing: -0.5 },
  hero: { fontFamily: fonts.fun, color: colors.text, letterSpacing: -0.5 },
  accentWrap: { alignSelf: 'flex-start', paddingBottom: 6 },
  heroAccent: { color: colors.lime },
  squiggle: { position: 'absolute', left: 0, bottom: -2, width: '100%', height: 10 },
  sub: { fontFamily: fonts.body, color: colors.muted, fontSize: 15, lineHeight: 22 },
  how: { fontFamily: fonts.body, color: colors.faint, fontSize: 13, lineHeight: 18 },
  trouble: { alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 9 },
  troubleText: { fontFamily: fonts.body, fontSize: 13, color: colors.muted, textDecorationLine: 'underline' }
})
