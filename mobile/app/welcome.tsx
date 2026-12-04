import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { useRouter } from 'expo-router'
import { useEffect, useRef } from 'react'
import { Animated, Easing, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, FromAriyoo, Poster } from '../components/ui'
import { colors, fonts, type } from '../lib/theme'

// A few films from the catalog for the moving poster wall.
const ROWS = [
  [
    { id: 1, title: 'Parasite', year: 2019, genres: ['Thriller'], origin_language: 'Korean' },
    { id: 2, title: 'Spirited Away', year: 2001, genres: ['Animation'], origin_language: 'Japanese' },
    { id: 3, title: 'Kumbalangi Nights', year: 2019, genres: ['Drama'], origin_language: 'Malayalam' },
    { id: 4, title: 'Amélie', year: 2001, genres: ['Romance'], origin_language: 'French' },
    { id: 5, title: 'Get Out', year: 2017, genres: ['Horror'], origin_language: 'English' }
  ],
  [
    { id: 6, title: 'Interstellar', year: 2014, genres: ['Sci-Fi'], origin_language: 'English' },
    { id: 7, title: 'Before Sunrise', year: 1995, genres: ['Romance'], origin_language: 'English' },
    { id: 8, title: 'Mad Max: Fury Road', year: 2015, genres: ['Action'], origin_language: 'English' },
    { id: 9, title: 'Drishyam', year: 2013, genres: ['Crime'], origin_language: 'Malayalam' },
    { id: 10, title: 'Paddington 2', year: 2017, genres: ['Comedy'], origin_language: 'English' }
  ],
  [
    { id: 11, title: 'In the Mood for Love', year: 2000, genres: ['Romance'], origin_language: 'Cantonese' },
    { id: 12, title: 'La La Land', year: 2016, genres: ['Musical'], origin_language: 'English' },
    { id: 13, title: "Pan's Labyrinth", year: 2006, genres: ['Fantasy'], origin_language: 'Spanish' },
    { id: 14, title: 'Whiplash', year: 2014, genres: ['Drama'], origin_language: 'English' },
    { id: 15, title: 'The Godfather', year: 1972, genres: ['Crime'], origin_language: 'English' }
  ]
]

const POSTER_W = 104
const POSTER_H = 150
const GAP = 10

function PosterRow({ films, reverse, duration }: { films: (typeof ROWS)[number]; reverse: boolean; duration: number }) {
  const x = useRef(new Animated.Value(0)).current
  const stripWidth = films.length * (POSTER_W + GAP)
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(x, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [x, duration])
  const translateX = x.interpolate({ inputRange: [0, 1], outputRange: reverse ? [-stripWidth, 0] : [0, -stripWidth] })
  return (
    <Animated.View style={[styles.row, { transform: [{ translateX }] }]}>
      {[...films, ...films, ...films].map((film, index) => (
        <Poster key={`${film.id}-${index}`} film={film} width={POSTER_W} height={POSTER_H} style={styles.wallPoster} />
      ))}
    </Animated.View>
  )
}

export default function Welcome() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const wallHeight = Math.round(Math.min(height * 0.5, 3 * (POSTER_H + GAP) + 60))

  return (
    <View style={styles.screen}>
      {/* The clip keeps a straight bottom edge under the tilted wall; the fade sits on top, untilted. */}
      <View style={[styles.wallClip, { height: wallHeight }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.wall}>
          {ROWS.map((films, i) => (
            <PosterRow key={i} films={films} reverse={i % 2 === 1} duration={38000 + i * 7000} />
          ))}
        </View>
        <LinearGradient colors={['rgba(23,21,29,0)', 'rgba(23,21,29,0.85)', colors.bg]} locations={[0, 0.65, 1]} style={[styles.fade, { height: wallHeight * 0.55 }]} />
      </View>

      <View style={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.logoRow} accessible accessibilityRole="header" accessibilityLabel="TwoTickets">
          <Image source={require('../assets/brand-mark.png')} style={styles.logoMark} />
          <Text style={styles.logo}>twotickets</Text>
        </View>
        <Text style={type.hero}>
          Good movies.{'\n'}
          <Text style={styles.heroAccent}>Better company.</Text>
        </Text>
        <Text style={[type.body, styles.sub]}>
          Meet the people who love (and can’t stand) the films you do: a date, or your next best friend.
        </Text>
        {/* How it works, in one glance: every swipe teaches the app your taste. */}
        <View style={styles.how} accessible accessibilityLabel="Swipe right on films you liked, left on ones you didn't, up or down to skip. Every swipe makes your matches better.">
          <View style={styles.howRow}>
            <View style={styles.howStep}>
              <Ionicons name="heart" size={16} color={colors.lime} />
              <Text style={styles.howText}>Liked it? Swipe right</Text>
            </View>
            <View style={styles.howStep}>
              <Ionicons name="close" size={16} color={colors.red} />
              <Text style={styles.howText}>Didn’t? Swipe left</Text>
            </View>
          </View>
          <Text style={styles.howNote}>Every swipe teaches TwoTickets your taste, so your matches get better each day.</Text>
        </View>
        <Button title="Get started" icon="sparkles" onPress={() => router.push('/signup')} />
        <Button title="I already have an account" variant="ghost" onPress={() => router.push('/login')} />
        <FromAriyoo />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  wallClip: { overflow: 'hidden' },
  wall: { paddingTop: 54, gap: GAP, transform: [{ rotate: '-6deg' }, { scale: 1.12 }] },
  row: { flexDirection: 'row', gap: GAP },
  wallPoster: { borderRadius: 18, padding: 12 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  content: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 24, gap: 14 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  logoMark: { width: 40, height: 40 },
  logo: { fontFamily: fonts.display, fontSize: 24, color: colors.text, letterSpacing: -1 },
  heroAccent: { color: colors.lime },
  sub: { color: colors.muted },
  how: { gap: 8, marginBottom: 8 },
  howRow: { flexDirection: 'row', gap: 8 },
  howStep: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 9 },
  howText: { fontFamily: fonts.semi, color: colors.text, fontSize: 13, flexShrink: 1 },
  howNote: { color: colors.muted, fontSize: 13, lineHeight: 18 }
})
