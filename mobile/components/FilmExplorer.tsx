import { Ionicons } from '@expo/vector-icons'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { apiFetch } from '../lib/api'
import { inOrder } from '../lib/inOrder'
import { mergeAnswers, MIN_SEARCH, searchFilms } from '../lib/filmSearch'
import { isSaved, refreshWatchlist } from '../lib/watchlist'
import { colors, radii, type } from '../lib/theme'
import type { FilmItem, Reaction } from '../lib/types'
import { FilmRow } from './FilmRow'
import { Button } from './ui'

// Explore: search any film, or rate the editorial picks: 15 films you haven't answered, a global mix of
// every kind of film (modern and classic), with Shuffle for 15 more. Rate inline.
export function FilmExplorer() {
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

  const loadPicks = useCallback(async () => {
    const id = ++request.current
    setLoading(true)
    setError('')
    try {
      const data = await apiFetch<{ films: FilmItem[] }>(`/movies/editorial?shuffle=${shuffle}`)
      if (id !== request.current) return
      setFilms(data.films || [])
      setAnswers(null)
    } catch (err) {
      if (id === request.current) setError(err instanceof Error ? err.message : 'Could not load films')
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [shuffle])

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

  async function rate(film: FilmItem, reaction: Reaction) {
    const previous = film.myRating
    setFilms((list) => list.map((f) => (f.id === film.id ? { ...f, myRating: reaction } : f)))
    try {
      await inOrder(`rate ${film.id}`, () => apiFetch(`/movies/${film.id}/rate`, { method: 'POST', body: JSON.stringify({ reaction }) }))
      // Seen it now: the server took it off the watchlist, so the bookmark follows.
      if (reaction !== 'skip' && isSaved(film.id)) refreshWatchlist().catch(() => null)
    } catch (err) {
      setFilms((list) => list.map((f) => (f.id === film.id ? { ...f, myRating: previous } : f)))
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
        {shown.map((film) => (
          <FilmRow key={film.id} film={film} onRate={rate} showSave editorial />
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

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  looking: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  // minWidth: in a browser a text box is at least 20 letters wide otherwise, and ran out of its frame on small phones.
  search: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, paddingVertical: 13 },
  error: { color: colors.red },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shuffle: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 8, minHeight: 36 },
  shuffleText: { color: colors.text, fontSize: 13, fontWeight: '600' }
})
