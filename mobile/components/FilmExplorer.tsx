import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { apiFetch } from '../lib/api'
import { useAuth } from '../lib/auth'
import { logFilm } from '../lib/diary'
import { localDay } from '../lib/diaryFormat'
import { freshOnes, rememberVanish, vanishOn } from '../lib/vanish'
import { inOrder } from '../lib/inOrder'
import { mergeAnswers, MIN_SEARCH, searchFilms } from '../lib/filmSearch'
import { isSaved, refreshWatchlist } from '../lib/watchlist'
import { colors, radii, type } from '../lib/theme'
import type { FilmItem, Reaction } from '../lib/types'
import { FilmRow } from './FilmRow'
import { Button } from './ui'

// Explore: search any film, or rate the editorial picks: 15 films you haven't answered, a global mix of
// every kind of film (modern and classic), with Shuffle for 15 more. Rate inline. With Vanish on (the default),
// a pick you rate slides away, the ones below move up, and a new film joins at the bottom.
type Rated = { film: FilmItem; reaction: Reaction; previous: Reaction | null | undefined; at: number; five: 'no' | 'busy' | 'done' }
const WORDS: Record<Reaction, string> = { love: 'Liked', hate: 'Didn’t like', meh: 'So-so for', skip: 'Not seen:' }

export function FilmExplorer() {
  const { user } = useAuth()
  const [vanish, setVanish] = useState(true)
  // Picks leaving the list (fading out), the films waiting to join it, and the last rating, for Undo.
  const [leaving, setLeaving] = useState<Set<number>>(new Set())
  const spare = useRef<FilmItem[]>([])
  const refills = useRef(0)
  const [last, setLast] = useState<Rated | null>(null)
  const [query, setQuery] = useState('')
  const [films, setFilms] = useState<FilmItem[]>([])
  // What the list is an answer to: a search, or null for the picks. Never shown under the other one's heading.
  const [answers, setAnswers] = useState<string | null>(null)
  const [shuffle, setShuffle] = useState(0)
  const [loading, setLoading] = useState(false)
  // The stored films are in; the server is still looking for more.
  const [looking, setLooking] = useState(false)
  const [error, setError] = useState('')
  // Only the newest request may fill the list (typing, Shuffle and a slow answer can overlap).
  const request = useRef(0)
  const q = query.trim()
  const searching = q.length >= MIN_SEARCH

  // A new batch of picks for the bottom of the list. The server leaves out films already answered.
  const refill = useCallback(async (have: FilmItem[]) => {
    refills.current += 1
    const seed = (shuffle + 500 + refills.current) % 1001
    try {
      const data = await apiFetch<{ films: FilmItem[] }>(`/movies/editorial?shuffle=${seed}`)
      spare.current = [...spare.current, ...freshOnes(data.films || [], have, spare.current)]
    } catch {
      // No new films this time: the list just gets shorter.
    }
  }, [shuffle])

  const loadPicks = useCallback(async () => {
    const id = ++request.current
    setLoading(true)
    setError('')
    try {
      const data = await apiFetch<{ films: FilmItem[] }>(`/movies/editorial?shuffle=${shuffle}`)
      if (id !== request.current) return
      setFilms(data.films || [])
      setAnswers(null)
      setLast(null)
      spare.current = []
      // A few films in hand, so a rated pick is replaced at once.
      void refill(data.films || [])
    } catch (err) {
      if (id === request.current) setError(err instanceof Error ? err.message : 'Could not load films')
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [shuffle, refill])

  useEffect(() => {
    if (!searching) loadPicks()
  }, [searching, loadPicks])

  useEffect(() => {
    if (!searching) return
    const id = ++request.current
    setLoading(true)
    setLooking(false)
    setError('')
    let first = true
    const stop = searchFilms(
      (path) => apiFetch(path),
      q,
      (answer) => {
        if (id !== request.current) return
        setFilms(first ? answer.films : (shown) => mergeAnswers(shown, answer.films))
        first = false
        setAnswers(q)
        setLoading(false)
        setLooking(answer.looking)
      },
      (err) => {
        if (id !== request.current) return
        setError(err instanceof Error ? err.message : 'Could not load films')
        setLoading(false)
      }
    )
    return stop
  }, [q, searching])

  useEffect(() => {
    vanishOn().then(setVanish).catch(() => null)
  }, [])

  // A rated pick slides away; the next film from the spare ones joins at the bottom.
  function vanishFilm(film: FilmItem) {
    setLeaving((set) => new Set(set).add(film.id))
    setTimeout(() => {
      setLeaving((set) => {
        const next = new Set(set)
        next.delete(film.id)
        return next
      })
      setFilms((list) => {
        const kept = list.filter((f) => f.id !== film.id)
        const joining = spare.current.shift()
        if (spare.current.length < 3) void refill([...kept, ...(joining ? [joining] : [])])
        return joining ? [...kept, joining] : kept
      })
    }, 320)
  }

  async function makePerfect(rated: Rated) {
    if (!user || rated.five !== 'no') return
    setLast((l) => (l?.at === rated.at ? { ...l, five: 'busy' } : l))
    try {
      await logFilm(user.id, rated.film.id, { watchedOn: localDay(new Date()), stars: 10, note: '', rewatch: false })
      setLast((l) => (l?.at === rated.at ? { ...l, five: 'done' } : l))
    } catch (err) {
      setLast((l) => (l?.at === rated.at ? { ...l, five: 'no' } : l))
      setError(err instanceof Error ? err.message : 'Could not add it to your diary')
    }
  }

  // Undo puts the film back where it was, unrated, and takes the answer back on the server.
  async function undo(rated: Rated) {
    setLast(null)
    setFilms((list) => (list.some((f) => f.id === rated.film.id) ? list.map((f) => (f.id === rated.film.id ? { ...f, myRating: rated.previous ?? null } : f)) : [{ ...rated.film, myRating: rated.previous ?? null }, ...list]))
    try {
      await inOrder(`rate ${rated.film.id}`, () =>
        rated.previous
          ? apiFetch(`/movies/${rated.film.id}/rate`, { method: 'POST', body: JSON.stringify({ reaction: rated.previous }) })
          : apiFetch(`/movies/${rated.film.id}/rate`, { method: 'DELETE' })
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not undo')
    }
  }

  // Review: opens Log a film for this film, to give it stars, a date and a note.
  function review(film: FilmItem) {
    router.push({ pathname: '/diary-log', params: { filmId: String(film.id), title: film.title, ...(film.year ? { year: String(film.year) } : {}) } })
  }

  async function rate(film: FilmItem, reaction: Reaction) {
    const previous = film.myRating
    if (leaving.has(film.id)) return
    const away = vanish && !searching
    setLast({ film, reaction, previous, at: Date.now(), five: 'no' })
    if (away) vanishFilm(film)
    setFilms((list) => list.map((f) => (f.id === film.id ? { ...f, myRating: reaction } : f)))
    try {
      await inOrder(`rate ${film.id}`, () => apiFetch(`/movies/${film.id}/rate`, { method: 'POST', body: JSON.stringify({ reaction }) }))
      // Seen it now: the server took it off the watchlist, so the bookmark follows.
      if (reaction !== 'skip' && isSaved(film.id)) refreshWatchlist().catch(() => null)
    } catch (err) {
      // Not saved: the film comes back (at the top if it had already left) with its old answer.
      setFilms((list) => (list.some((f) => f.id === film.id) ? list.map((f) => (f.id === film.id ? { ...f, myRating: previous } : f)) : [{ ...film, myRating: previous }, ...list]))
      setLast(null)
      setError(err instanceof Error ? err.message : 'Could not save rating')
    }
  }

  const heading = searching ? 'Results' : 'Editorial picks'
  // While someone types on, the last search's films stay (they are close); the picks never pass for results.
  const shown = searching === (answers !== null) ? films : []
  const settled = searching && answers === q && !loading

  return (
    <View style={styles.wrap}>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.search}
          maxFontSizeMultiplier={1.4}
          value={query}
          onChangeText={setQuery}
          placeholder="Film, person or language"
          placeholderTextColor={colors.faint}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Search films"
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>
      <View style={styles.headRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.h2}>{heading}</Text>
          {!searching && <Text style={type.small}>{shown.length || 15} picks · a global mix, modern and classic</Text>}
        </View>
        {!searching && (
          <Pressable
            onPress={() => {
              const on = !vanish
              setVanish(on)
              rememberVanish(on)
            }}
            style={[styles.shuffle, vanish && styles.vanishOn]}
            accessibilityRole="switch"
            aria-checked={vanish}
            accessibilityLabel="Vanish: rated films leave the list"
            hitSlop={6}
          >
            <Ionicons name="sparkles" size={15} color={vanish ? colors.onLime : colors.text} />
            <Text style={[styles.shuffleText, vanish && { color: colors.onLime }]}>Vanish</Text>
          </Pressable>
        )}
        {!searching && (
          <Pressable
            onPress={() => setShuffle((n) => n + 1)}
            style={styles.shuffle}
            accessibilityRole="button"
            accessibilityLabel="Shuffle: 15 new picks"
            hitSlop={6}
          >
            <Ionicons name="shuffle" size={16} color={colors.text} />
            <Text style={styles.shuffleText}>Shuffle</Text>
          </Pressable>
        )}
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !shown.length ? <ActivityIndicator color={colors.lime} style={{ marginTop: 24 }} accessibilityLabel="Loading films" /> : null}
      {settled && !shown.length && !looking ? <Text style={type.small}>Nothing found for “{q}”. Tell us in Settings → Send feedback.</Text> : null}
      {last && !searching ? (
        <View style={styles.lastRow} accessibilityLiveRegion="polite">
          <Text style={styles.lastText} numberOfLines={1}>
            {last.five === 'done' ? `${last.film.title} is in your Perfect 5/5` : `${WORDS[last.reaction]} ${last.film.title}`}
          </Text>
          {last.reaction === 'love' && last.five !== 'done' ? (
            <Pressable onPress={() => makePerfect(last)} disabled={last.five === 'busy'} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Make ${last.film.title} a five-star film`}>
              <Text style={styles.lastAction}>{last.five === 'busy' ? 'Adding…' : 'Make it 5/5'}</Text>
            </Pressable>
          ) : null}
          {last.five !== 'done' ? (
            <Pressable onPress={() => undo(last)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Undo your answer for ${last.film.title}`}>
              <Text style={styles.lastAction}>Undo</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={{ gap: 10 }}>
        {shown.map((film) => (
          <Vanishing key={film.id} leaving={leaving.has(film.id)}>
            <FilmRow film={film} onRate={rate} onLog={review} showSave editorial />
          </Vanishing>
        ))}
      </View>
      {settled && looking ? <LookingFurther /> : null}
      {!searching && shown.length > 0 ? (
        <Button title="Shuffle for 15 more" icon="shuffle" variant="secondary" size="md" onPress={() => setShuffle((n) => n + 1)} loading={loading} />
      ) : null}
      {!searching && !loading && !error && answers === null && !films.length ? <Text style={type.small}>You&apos;ve rated every film in the catalog. Search for any other film.</Text> : null}
    </View>
  )
}

/** Under the films found so far, while the server looks for more. */
export function LookingFurther() {
  return (
    <View style={styles.looking} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.muted} size="small" />
      <Text style={type.small}>Looking for more films…</Text>
    </View>
  )
}

// Fades and slides a rated pick away before it leaves the list; new picks fade in.
function Vanishing({ leaving, children }: { leaving: boolean; children: ReactNode }) {
  const shown = useRef(new Animated.Value(0)).current
  useEffect(() => {
    Animated.timing(shown, { toValue: leaving ? 0 : 1, duration: leaving ? 280 : 220, useNativeDriver: false }).start()
  }, [leaving, shown])
  const style = { opacity: shown, transform: [{ translateX: shown.interpolate({ inputRange: [0, 1], outputRange: [leaving ? 40 : 0, 0] }) }] }
  return <Animated.View style={style}>{children}</Animated.View>
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  looking: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  // minWidth: in a browser a text box is at least 20 letters wide otherwise, and ran out of its frame on small phones.
  search: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, paddingVertical: 13 },
  error: { color: colors.red },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shuffle: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 8, minHeight: 36 },
  shuffleText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  vanishOn: { backgroundColor: colors.cyan, borderColor: colors.cyan },
  lastRow: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.cardHigh, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderStrong, paddingHorizontal: 14, paddingVertical: 10 },
  lastText: { flex: 1, color: colors.text, fontSize: 14 },
  lastAction: { color: colors.lime, fontSize: 13, fontWeight: '700' }
})
