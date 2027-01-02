import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { Fragment, useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { apiFetch } from '../lib/api'
import { useAuth } from '../lib/auth'
import { logFilm } from '../lib/diary'
import { localDay } from '../lib/diaryFormat'
import { undoPlan } from '../lib/deckQueue'
import { noPicks, picksReducer, rememberVanish, SPARE_LOW, vanishOn, type PicksEvent, type PicksState } from '../lib/vanish'
import { inOrder } from '../lib/inOrder'
import { mergeAnswers, MIN_SEARCH, searchFilms } from '../lib/filmSearch'
import { useReduceMotion } from '../lib/useReduceMotion'
import { isSaved, refreshWatchlist } from '../lib/watchlist'
import { SMALL_PHONE, useScreenSize } from '../lib/screenSize'
import { colors, radii, type } from '../lib/theme'
import type { FilmItem, Reaction } from '../lib/types'
import { FilmRow } from './FilmRow'
import { SearchIdeas } from './SearchIdeas'
import { Button } from './ui'

// Explore: search any film, or rate the editorial picks: 15 films you haven't answered, a global mix of
// every kind of film (modern and classic), with Shuffle for 15 more. Rate inline. With Vanish on (the default),
// a pick you rate slides away, the ones below move up, and a new film joins at the bottom.
/** The pick answered last, for the line that offers Undo where the film was. `place`: where it stood in the list. */
type Rated = { film: FilmItem; reaction: Reaction; previous: Reaction | null; place: number; wasSaved: boolean; at: number; five: 'no' | 'busy' | 'done' }
const WORDS: Record<Reaction, string> = { love: 'Liked', hate: 'Didn’t like', meh: 'So-so for', skip: 'Not seen:' }
/** How long a rated pick takes to fade before it leaves the list. */
const LEAVE_MS = 320

export function FilmExplorer() {
  const { user } = useAuth()
  const [vanish, setVanish] = useState(true)
  // The picks shown, those waiting to join, and those fading out (lib/vanish.ts); a search has its own list.
  const [picks, change] = useReducer(picksReducer as (state: PicksState<FilmItem>, event: PicksEvent<FilmItem>) => PicksState<FilmItem>, undefined, noPicks<FilmItem>)
  // Which picks these are: the request that brought them (0 before the first), and how many it brought.
  const [batch, setBatch] = useState({ id: 0, size: 0 })
  const refills = useRef(0)
  const refilling = useRef(false)
  const [last, setLast] = useState<Rated | null>(null)
  // The newest answer (or Undo) for each film, by number: an older one that fails must not change what a newer one says.
  const newest = useRef(new Map<number, number>())
  const turns = useRef(0)
  // React state updates a frame late; this stops a double tap from logging the film twice.
  const adding = useRef(false)
  const { width } = useScreenSize()
  const [query, setQuery] = useState('')
  // From the first tap into the search box on: things to search for, in a line under it.
  const [ideas, setIdeas] = useState(false)
  const [results, setResults] = useState<FilmItem[]>([])
  // The search the results are an answer to, or null: picks and results never show under each other's heading.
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

  const loadPicks = useCallback(async () => {
    const id = ++request.current
    setLoading(true)
    setLooking(false)
    setError('')
    try {
      const data = await apiFetch<{ films: FilmItem[] }>(`/movies/editorial?shuffle=${shuffle}`)
      if (id !== request.current) return
      change({ type: 'loaded', films: data.films || [] })
      setAnswers(null)
      setLast(null)
      setBatch({ id, size: data.films?.length || 0 })
    } catch (err) {
      if (id === request.current) setError(err instanceof Error ? err.message : 'Could not load films')
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [shuffle])

  useEffect(() => {
    if (!searching) loadPicks()
  }, [loadPicks, searching])

  // A few films in hand, so a rated pick is replaced at once. Asked for again after each answer while there are too
  // few; if no new ones come, the list just gets shorter.
  const short = vanish && batch.size > 0 && !searching && picks.spare.length < SPARE_LOW
  useEffect(() => {
    if (!short || refilling.current) return
    refilling.current = true
    refills.current += 1
    apiFetch<{ films: FilmItem[] }>(`/movies/editorial?shuffle=${(shuffle + 500 + refills.current) % 1001}`)
      .then((data) => change({ type: 'refilled', films: data.films || [] }))
      .catch(() => null)
      .finally(() => {
        refilling.current = false
      })
  }, [short, batch.id, picks.answered.length, shuffle])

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
        setResults(first ? answer.films : (shown) => mergeAnswers(shown, answer.films))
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

  async function makePerfect(rated: Rated) {
    if (!user || rated.five !== 'no' || adding.current) return
    adding.current = true
    setError('')
    setLast((l) => (l?.at === rated.at ? { ...l, five: 'busy' } : l))
    try {
      await logFilm(user.id, rated.film.id, { watchedOn: localDay(new Date()), stars: 10, note: '', rewatch: false })
      setLast((l) => (l?.at === rated.at ? { ...l, five: 'done' } : l))
    } catch (err) {
      setLast((l) => (l?.at === rated.at ? { ...l, five: 'no' } : l))
      setError(err instanceof Error ? err.message : 'Could not add it to your diary')
    } finally {
      adding.current = false
    }
  }

  // Undo puts the film back where it was and takes the answer back on the server, with its place on the watchlist if
  // the answer took that. If the server refuses, the film shows the answer it still has.
  async function undo(rated: Rated) {
    const { film, reaction, previous, place } = rated
    if (newest.current.get(film.id) !== rated.at) return
    const at = ++turns.current
    newest.current.set(film.id, at)
    setLast(null)
    setError('')
    change({ type: 'back', film, place, rating: previous })
    const plan = undoPlan(film.id, reaction, previous, rated.wasSaved)
    const send = plan.request
    if (!send) return
    try {
      await inOrder(`rate ${film.id}`, () => apiFetch(send.path, { method: send.method, ...(send.body ? { body: JSON.stringify(send.body) } : {}) }))
    } catch (err) {
      if (newest.current.get(film.id) !== at) return
      change({ type: 'rated', id: film.id, rating: reaction, leaves: false })
      setError(err instanceof Error ? err.message : 'Could not undo')
      return
    }
    if (plan.restoreWatchlist) {
      await apiFetch(`/movies/${film.id}/watchlist`, { method: 'PUT' }).catch(() => null)
      refreshWatchlist().catch(() => null)
    }
  }

  // Review: opens Log a film for this film, to give it stars, a date and a note.
  function review(film: FilmItem) {
    router.push({ pathname: '/diary-log', params: { filmId: String(film.id), title: film.title, ...(film.year ? { year: String(film.year) } : {}) } })
  }

  async function rate(film: FilmItem, reaction: Reaction) {
    if (picks.leaving.includes(film.id)) return
    const previous = film.myRating ?? null
    const wasSaved = isSaved(film.id)
    const place = picks.list.findIndex((f) => f.id === film.id)
    const from = request.current
    const at = ++turns.current
    newest.current.set(film.id, at)
    setError('')
    change({ type: 'rated', id: film.id, rating: reaction, leaves: vanish && !searching })
    if (searching) setResults((list) => list.map((f) => (f.id === film.id ? { ...f, myRating: reaction } : f)))
    else {
      setLast({ film, reaction, previous, place, wasSaved, at, five: 'no' })
      if (vanish) setTimeout(() => change({ type: 'left', id: film.id }), LEAVE_MS)
    }
    try {
      await inOrder(`rate ${film.id}`, () => apiFetch(`/movies/${film.id}/rate`, { method: 'POST', body: JSON.stringify({ reaction }) }))
      // Seen it now: the server took it off the watchlist, so the bookmark follows.
      if (reaction !== 'skip' && isSaved(film.id)) refreshWatchlist().catch(() => null)
    } catch (err) {
      if (newest.current.get(film.id) !== at) return
      // Not saved: the film comes back where it was, with its old answer, unless other films are shown by now.
      change({ type: 'back', film, place: from === request.current ? place : -1, rating: previous })
      setResults((list) => list.map((f) => (f.id === film.id ? { ...f, myRating: previous } : f)))
      setLast((l) => (l?.at === at ? null : l))
      setError(err instanceof Error ? err.message : 'Could not save rating')
    }
  }

  const heading = searching ? 'Results' : 'Editorial picks'
  // While someone types on, the last search's films stay (they are close); the picks never pass for results.
  const shown = searching ? (answers !== null ? results : []) : answers === null ? picks.list : []
  const settled = searching && answers === q && !loading
  // The line with Undo stands where the film was, so it is in sight however far down the list that is.
  const lastAt = last ? shown.findIndex((f) => f.id === last.film.id) : -1
  const lineAt = !last || searching ? -1 : lastAt >= 0 ? lastAt + 1 : Math.min(Math.max(last.place, 0), shown.length)
  const line = last ? <LastRated rated={last} onUndo={undo} onPerfect={makePerfect} /> : null

  return (
    <View style={styles.wrap}>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.search}
          maxFontSizeMultiplier={1.4}
          value={query}
          onChangeText={setQuery}
          onFocus={() => setIdeas(true)}
          placeholder="Film, person or language"
          maxLength={60}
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
      {ideas ? <SearchIdeas query={query} onSearch={setQuery} films={user?.topFilms} edge={20} /> : null}
      <View style={[styles.headRow, width < SMALL_PHONE && { flexWrap: 'wrap' }]}>
        {/* On a small phone the two buttons go under the words, instead of squeezing them. */}
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: width < SMALL_PHONE ? '100%' : 0, gap: 2 }}>
          <Text style={type.h2}>{heading}</Text>
          {!searching && <Text style={type.small}>{shown.length ? `${shown.length} ${shown.length === 1 ? 'pick' : 'picks'} · ` : ''}a global mix, modern and classic</Text>}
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
      <View style={{ gap: 10 }}>
        {shown.map((film, i) => (
          <Fragment key={film.id}>
            {i === lineAt ? line : null}
            <Vanishing leaving={!searching && picks.leaving.includes(film.id)}>
              <FilmRow film={film} onRate={rate} onLog={review} showSave editorial />
            </Vanishing>
          </Fragment>
        ))}
        {lineAt === shown.length ? line : null}
      </View>
      {settled && looking ? <LookingFurther /> : null}
      {!searching && batch.size > 0 ? (
        <Button title="Shuffle for 15 more" icon="shuffle" variant="secondary" size="md" onPress={() => setShuffle((n) => n + 1)} loading={loading} />
      ) : null}
      {!searching && !loading && !error && batch.id > 0 && batch.size === 0 ? <Text style={type.small}>You&apos;ve rated every film in the catalog. Search for any other film.</Text> : null}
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

// What you just answered, with Undo, and for a film you liked a way to make it a five-star one.
function LastRated({ rated, onUndo, onPerfect }: { rated: Rated; onUndo: (rated: Rated) => void; onPerfect: (rated: Rated) => void }) {
  const { film, reaction, five } = rated
  return (
    <View style={styles.lastRow} accessibilityLiveRegion="polite">
      <Text style={styles.lastText} numberOfLines={1}>
        {five === 'done' ? `${film.title} is in your Perfect 5/5` : `${WORDS[reaction]} ${film.title}`}
      </Text>
      {reaction === 'love' && five !== 'done' ? (
        <Pressable onPress={() => onPerfect(rated)} disabled={five === 'busy'} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Make ${film.title} a five-star film`}>
          <Text style={styles.lastAction}>{five === 'busy' ? 'Adding…' : 'Make it 5/5'}</Text>
        </Pressable>
      ) : null}
      {five === 'no' ? (
        <Pressable onPress={() => onUndo(rated)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Undo your answer for ${film.title}`}>
          <Text style={styles.lastAction}>Undo</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

// Fades and slides a rated pick away before it leaves the list; new picks fade in. Neither for someone who asked for
// less motion.
function Vanishing({ leaving, children }: { leaving: boolean; children: ReactNode }) {
  const still = useReduceMotion()
  const [shown] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (still) shown.setValue(leaving ? 0 : 1)
    else Animated.timing(shown, { toValue: leaving ? 0 : 1, duration: leaving ? 280 : 220, useNativeDriver: false }).start()
  }, [leaving, shown, still])
  const style = { opacity: shown, transform: [{ translateX: shown.interpolate({ inputRange: [0, 1], outputRange: [leaving && !still ? 40 : 0, 0] }) }] }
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
