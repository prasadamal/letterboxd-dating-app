import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FilmSwipeDeck } from '../components/FilmSwipeDeck'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { Button, Card } from '../components/ui'
import { apiFetch } from '../lib/api'
import { appleEnabled } from '../lib/appleAuth'
import { googleEnabled, googleRedirectWaiting } from '../lib/googleAuth'
import { crowdMatch, dropGuestAnswer, keepGuestAnswer, readGuestAnswers, utcDay } from '../lib/guestAnswers'
import type { Movie, Reaction } from '../lib/types'
import { colors, fonts, type } from '../lib/theme'

// How long a mis-swipe can still be taken back, as on Today.
const UNDO_MS = 6_000

/**
 * Today's ten for someone without an account, straight from the welcome screen. Answers stay on this phone;
 * at the end, "See how everyone voted" asks for Google, and Today saves the answers to the new account.
 */
export default function TryToday() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [all, setAll] = useState<Movie[] | null>(null)
  const [answers, setAnswers] = useState<Map<number, Reaction>>(new Map())
  const [error, setError] = useState('')
  const [last, setLast] = useState<Movie | null>(null)
  // Back from Google's page (web version): the sign-in finishes on this screen, so its button must be there.
  const [returning] = useState(() => googleRedirectWaiting('login'))
  const loadSeq = useRef(0)

  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    setError('')
    try {
      const [daily, saved] = await Promise.all([apiFetch<{ movies: Movie[]; number: number }>('/public/daily'), readGuestAnswers()])
      if (seq !== loadSeq.current) return
      // Answers from earlier today (the app was closed halfway) count; yesterday's don't.
      const kept = new Map<number, Reaction>()
      if (saved?.day === utcDay()) for (const a of saved.answers) kept.set(a.movieId, a.reaction)
      setAnswers(kept)
      setAll(daily.movies)
    } catch (err) {
      if (seq !== loadSeq.current) return
      setError(err instanceof Error ? err.message : 'Couldn’t load today’s films')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!last) return
    const timer = setTimeout(() => setLast(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [last])

  async function rate(movie: Movie, reaction: Reaction) {
    await keepGuestAnswer({ movieId: movie.id, reaction })
    setAnswers((prev) => new Map(prev).set(movie.id, reaction))
    setLast(movie)
  }

  async function undo() {
    const movie = last
    if (!movie) return
    setLast(null)
    await dropGuestAnswer(movie.id).catch(() => undefined)
    setAnswers((prev) => {
      const next = new Map(prev)
      next.delete(movie.id)
      return next
    })
  }

  const left = (all ?? []).filter((m) => !answers.has(m.id))
  const total = all?.length ?? 0
  const done = all !== null && left.length === 0
  const match = all ? crowdMatch(all, answers) : { agreed: 0, compared: 0 }

  const signIn = googleEnabled || appleEnabled ? <GoogleSignIn /> : <Text style={type.small}>Sign-in isn’t available in this version of the app yet.</Text>

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.top}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={[type.label, { flex: 1 }]}>{total ? `Today’s films · ${Math.min(total - left.length + (done ? 0 : 1), total)} of ${total}` : 'Today’s films'}</Text>
        {!done && !returning ? (
          <Pressable onPress={() => router.replace('/welcome')} accessibilityRole="button" hitSlop={10}>
            <Text style={styles.signInLink}>Sign in</Text>
          </Pressable>
        ) : null}
      </View>

      {returning && !done ? (
        <View style={styles.center}>{signIn}</View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={type.h2}>Couldn’t load today’s films</Text>
          <Text style={[type.body, { textAlign: 'center' }]}>{error}</Text>
          <Button title="Try again" icon="refresh" onPress={load} style={{ alignSelf: 'stretch' }} />
          <Button title="Sign in instead" variant="secondary" onPress={() => router.replace('/welcome')} style={{ alignSelf: 'stretch' }} />
        </View>
      ) : all === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.lime} size="large" />
        </View>
      ) : done ? (
        <ScrollView contentContainerStyle={[styles.doneWrap, { paddingBottom: insets.bottom + 24 }]}>
          <Text style={type.label}>No account needed so far</Text>
          <Text style={styles.doneTitle} accessibilityRole="header">
            {total ? 'That’s today’s films 🎟️' : 'No films today yet'}
          </Text>
          {match.compared > 0 ? (
            <Text style={type.body}>
              You agreed with most people on {match.agreed} of {match.compared}. Sign in to see how everyone voted, film by film.
            </Text>
          ) : (
            <Text style={type.body}>Sign in to see how everyone voted, film by film.</Text>
          )}
          <Card style={styles.signInCard}>
            <Text style={type.h3}>See how everyone voted</Text>
            <Text style={type.small}>
              Your {answers.size} {answers.size === 1 ? 'answer is' : 'answers are'} kept on this phone and saved to your account when you sign in. Your streak starts today.
            </Text>
            {signIn}
          </Card>
          {last ? (
            <Pressable onPress={undo} accessibilityRole="button" style={styles.undo}>
              <Ionicons name="arrow-undo" size={16} color={colors.text} />
              <Text style={styles.undoText} numberOfLines={1}>Mis-swiped {last.title}? Undo</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          <FilmSwipeDeck movies={left} total={Math.max(total, 1)} onRate={rate} undoTitle={last?.title ?? null} onUndo={undo} />
          <Text style={[type.small, styles.note]}>Your answers stay on this phone until you sign in.</Text>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  // Swiped posters fly past the edge: cut them there, so the browser page never gets wider than the screen.
  screen: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 6 },
  signInLink: { fontFamily: fonts.semi, color: colors.lime, fontSize: 15 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  doneWrap: { padding: 24, gap: 14 },
  doneTitle: { ...type.h1 },
  signInCard: { gap: 10, marginTop: 6 },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', padding: 10 },
  undoText: { ...type.small, color: colors.text },
  note: { textAlign: 'center', paddingHorizontal: 24, paddingBottom: 12 }
})
