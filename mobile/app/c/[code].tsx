import challengeMemory from '../../lib/challengeMemory'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { ThreeCompareView } from '../../components/ThreeCompareView'
import { Button, FormScroll, FromAriyoo, Poster } from '../../components/ui'
import { REACTIONS } from '../../lib/reactions'
import { ApiError, apiFetch } from '../../lib/api'
import { linkIsBad } from '../../lib/linkError'
import { useAuth } from '../../lib/auth'
import { WEB_URL } from '../../lib/profileOptions'
import { colors, fonts, radii, type } from '../../lib/theme'
import { SLOW_HINT, useSlowHint } from '../../lib/useSlowHint'

type Answer = 'love' | 'hate' | 'meh' | 'skip'
type ChallengeFilm = { id: number; title: string; year?: number; genres?: string[]; origin_language?: string; poster_url?: string | null }
type Challenge = { kind?: 'daily' | 'three'; name: string; number: number; films: ChallengeFilm[] }
type Result = {
  kind?: 'daily' | 'three'
  owner: string
  score: number
  same: number
  total: number
  verdict: { title: string; line: string }
  films: { id: number; mine: Answer; theirs: Answer; same: boolean }[]
  filmsInfo?: { id: number; title: string }[]
}

const WORD: Record<Answer, string> = { love: 'Liked it', hate: 'Didn’t like', meh: 'So-so', skip: 'Not seen' }

// A friend's daily challenge, opened from their link (ariyoo.app/twotickets/c/<code>): answer the same films,
// then see how connected you are. No account needed. Part of the web version, so it opens at once instead
// of waiting for the API's own page to wake.
export default function ChallengeScreen() {
  const { code: rawCode } = useLocalSearchParams<{ code: string }>()
  const code = String(rawCode || '')
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  // Why the challenge isn't on screen: the link is no good, or it couldn't be loaded (then it can be tried again).
  const [problem, setProblem] = useState<{ text: string; retry: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [name, setName] = useState(user?.name?.split(' ')[0] || '')
  const [answers, setAnswers] = useState<Record<number, Answer>>({})
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<Result | null>(() => challengeMemory.read<Result>(code))
  const slow = useSlowHint(!challenge && !problem)

  useEffect(() => {
    let live = true
    apiFetch<{ challenge: Challenge }>(`/public/challenges/${encodeURIComponent(code)}`)
      .then((data) => live && setChallenge(data.challenge))
      .catch((err) => {
        if (!live) return
        if (err instanceof ApiError && err.code === 'CHALLENGE_ENDED') setProblem({ text: 'This challenge has ended. Ask for a new link.', retry: false })
        else if (linkIsBad(err)) setProblem({ text: 'This challenge isn’t available. The link may be mistyped.', retry: false })
        else setProblem({ text: 'Couldn’t load the challenge. Check your connection and try again.', retry: true })
      })
    return () => {
      live = false
    }
  }, [code, attempt])

  const films = useMemo(() => challenge?.films || [], [challenge])
  const answered = films.filter((f) => answers[f.id]).length
  const ready = films.length > 0 && answered === films.length && name.trim().length > 0
  const titleOf = (id: number) => result?.filmsInfo?.find((f) => f.id === id)?.title || films.find((f) => f.id === id)?.title || ''

  async function submit() {
    if (!ready || sending) return
    setSending(true)
    setError('')
    try {
      const data = await apiFetch<{ result: Result }>(`/public/challenges/${encodeURIComponent(code)}/answers`, {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), answers })
      })
      setResult(data.result)
      challengeMemory.write(code, data.result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your answers. Try again.')
    } finally {
      setSending(false)
    }
  }

  const open = () => router.replace(user ? '/(tabs)/home' : '/welcome')

  return (
    <FormScroll style={styles.screen} contentContainerStyle={[styles.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }]}>
      <Text style={styles.brand}>TwoTickets</Text>
      {!challenge && !problem && (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.lime} />
          <Text style={type.small}>{slow ? SLOW_HINT : 'Loading the challenge…'}</Text>
        </View>
      )}
      {problem && !challenge && (
        <View style={styles.panel}>
          <Text style={type.h2}>{problem.text}</Text>
          {problem.retry && (
            <Button
              title="Try again"
              icon="refresh"
              onPress={() => {
                setProblem(null)
                setAttempt((n) => n + 1)
              }}
            />
          )}
          <Button title="Make your own" icon="arrow-forward" variant={problem.retry ? 'secondary' : 'primary'} onPress={open} />
        </View>
      )}

      {challenge && result && (result.kind === 'three' || challenge.kind === 'three') && (
        <>
          <View style={styles.hero}>
            <Text style={type.h1} accessibilityRole="header">
              You and {result.owner}
            </Text>
            <Text style={type.body}>
              Same answer on {result.same} of {result.total} films.
            </Text>
          </View>
          <View style={styles.panel}>
            <ThreeCompareView
              films={films}
              a={Object.fromEntries(result.films.map((f) => [f.id, f.mine]))}
              b={Object.fromEntries(result.films.map((f) => [f.id, f.theirs]))}
              aName="You"
              bName={result.owner}
            />
          </View>
          {/* Optional: the result is already here without an account. */}
          <Button title={user ? 'Open TwoTickets' : 'Get your own taste profile'} variant="secondary" onPress={open} />
        </>
      )}

      {challenge && result && result.kind !== 'three' && challenge.kind !== 'three' && (
        <>
          <View style={styles.hero}>
            <Text style={type.label}>You and {result.owner}</Text>
            <Text style={styles.score}>{result.score}%</Text>
            <Text style={type.h2}>{result.verdict.title}</Text>
            <Text style={type.body}>{result.verdict.line}</Text>
            <Text style={type.small}>
              Same answer on {result.same} of {result.total} films
            </Text>
          </View>
          <View style={styles.panel}>
            <Text style={type.label}>Film by film</Text>
            {result.films.map((f) => (
              <View key={f.id} style={styles.compareRow}>
                <Text style={styles.compareTitle}>
                  {f.same ? '✓ ' : '≠ '}
                  {titleOf(f.id)}
                </Text>
                <Text style={type.small}>
                  You: {WORD[f.mine]} · {result.owner}: {WORD[f.theirs]}
                </Text>
              </View>
            ))}
          </View>
          <Button
            title="Share your result"
            icon="share-outline"
            onPress={() =>
              Share.share({ message: `${result.owner} and I are ${result.score}% connected on TwoTickets: ${result.verdict.title}. Take the challenge 🎬 ${WEB_URL}/c/?code=${encodeURIComponent(code)}` }).catch(() => null)
            }
          />
          <Button title={user ? 'Open TwoTickets' : 'Get TwoTickets'} variant="secondary" onPress={open} />
        </>
      )}

      {challenge && !result && (
        <>
          {challenge.kind === 'three' ? (
            <View style={styles.hero}>
              <Text style={type.h1} accessibilityRole="header">
                {challenge.name} sent you {films.length} films
              </Text>
              <Text style={type.body}>Pick one answer for each. No sign-up. You’ll see {challenge.name}’s answers next to yours.</Text>
            </View>
          ) : (
            <View style={styles.hero}>
              <Text style={type.label}>TwoTickets Daily #{challenge.number}</Text>
              <Text style={type.h1} accessibilityRole="header">
                {challenge.name} challenged you
              </Text>
              <Text style={type.body}>
                Rate the same {films.length} films. You’ll see {challenge.name}’s answers and how connected you are when you’re done.
              </Text>
            </View>
          )}
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            maxLength={40}
            placeholder="Your name, so they know who answered"
            placeholderTextColor={colors.faint}
            accessibilityLabel="Your name"
          />
          {films.map((film, index) => (
            <View key={film.id} style={styles.film}>
              <Poster film={{ ...film, poster_url: film.poster_url ?? null }} width={64} />
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={type.small}>
                  {index + 1} / {films.length}
                </Text>
                <Text style={styles.filmTitle}>{film.title}</Text>
                <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={`Your answer for ${film.title}`}>
                  {REACTIONS.map((choice) => {
                    const on = answers[film.id] === choice.key
                    return (
                      <Pressable
                        key={choice.key}
                        onPress={() => setAnswers((prev) => ({ ...prev, [film.id]: choice.key }))}
                        accessibilityRole="radio"
                        aria-checked={on}
                        accessibilityLabel={choice.label}
                        style={[styles.choice, on && { backgroundColor: choice.color, borderColor: choice.color }]}
                      >
                        <Ionicons name={choice.icon} size={14} color={on ? colors.onLime : choice.color} />
                        <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{choice.label}</Text>
                      </Pressable>
                    )
                  })}
                </View>
              </View>
            </View>
          ))}
          <Text style={type.small}>
            {answered} of {films.length} answered{!name.trim() && answered === films.length ? ' · add your name above' : ''}
          </Text>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Button
            title={challenge.kind === 'three' ? 'See how we compare' : `See how connected you are with ${challenge.name}`}
            onPress={submit}
            loading={sending}
            disabled={!ready}
          />
          <Text style={type.small}>Only your first name and these answers are shared with {challenge.name}.</Text>
        </>
      )}
      <FromAriyoo />
    </FormScroll>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 24, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  brand: { fontFamily: fonts.display, fontSize: 18, color: colors.text, letterSpacing: 2 },
  loading: { alignItems: 'center', gap: 12, paddingVertical: 48 },
  panel: { backgroundColor: colors.card, borderRadius: radii.lg, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border },
  hero: { backgroundColor: colors.cardHigh, borderRadius: radii.lg, padding: 20, gap: 8 },
  score: { fontFamily: fonts.display, fontSize: 56, color: colors.lime },
  compareRow: { gap: 2 },
  compareTitle: { fontFamily: fonts.semi, fontSize: 15, color: colors.text },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16 },
  film: { flexDirection: 'row', gap: 12, backgroundColor: colors.card, borderRadius: radii.md, padding: 12, borderWidth: 1, borderColor: colors.border },
  filmTitle: { fontFamily: fonts.semi, fontSize: 16, color: colors.text },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, paddingHorizontal: 12, paddingVertical: 8, minHeight: 36 },
  choiceText: { color: colors.text, fontSize: 13 },
  choiceTextOn: { color: colors.onLime },
  error: { color: colors.red }
})
