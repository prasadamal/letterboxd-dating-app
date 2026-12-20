import { Ionicons } from '@expo/vector-icons'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { apiFetch } from '../lib/api'
import { isSaved, refreshWatchlist } from '../lib/watchlist'
import { colors, radii, type } from '../lib/theme'
import type { FilmItem, Reaction } from '../lib/types'
import { FilmRow } from './FilmRow'

const PAGE = 20

// Explore: search any film, or browse films you haven't answered yet (best liked first), 20 at a time;
// more load as you scroll (the screen bumps `moreSignal` near the bottom). Rate inline.
export function FilmExplorer({ moreSignal = 0 }: { moreSignal?: number }) {
  const [query, setQuery] = useState('')
  const [films, setFilms] = useState<FilmItem[]>([])
  const [nextOffset, setNextOffset] = useState<number | null>(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // Only the newest request may fill the list; a ref also stops two "load more" calls in one frame.
  const request = useRef(0)
  const loadingMore = useRef(false)

  const load = useCallback(async () => {
    const id = ++request.current
    loadingMore.current = false
    setLoading(true)
    setError('')
    try {
      const q = query.trim()
      if (q.length >= 2) {
        const data = await apiFetch<{ films: FilmItem[] }>(`/movies/search?q=${encodeURIComponent(q)}`)
        if (id !== request.current) return
        setFilms(data.films || [])
        setNextOffset(null)
      } else {
        const data = await apiFetch<{ films: FilmItem[]; nextOffset?: number | null }>(`/movies/top?fresh=1&limit=${PAGE}`)
        if (id !== request.current) return
        setFilms(data.films || [])
        setNextOffset(data.nextOffset ?? null)
      }
    } catch (err) {
      if (id === request.current) setError(err instanceof Error ? err.message : 'Could not load films')
    } finally {
      if (id === request.current) setLoading(false)
    }
  }, [query])

  useEffect(() => {
    const timer = setTimeout(() => load(), query ? 300 : 0)
    return () => clearTimeout(timer)
  }, [load, query])

  const loadMore = useCallback(async () => {
    if (loadingMore.current || nextOffset == null || query.trim().length >= 2) return
    loadingMore.current = true
    const id = request.current
    setLoading(true)
    try {
      const data = await apiFetch<{ films: FilmItem[]; nextOffset?: number | null }>(`/movies/top?fresh=1&limit=${PAGE}&offset=${nextOffset}`)
      if (id !== request.current) return
      setFilms((list) => {
        const have = new Set(list.map((f) => f.id))
        return [...list, ...(data.films || []).filter((f) => !have.has(f.id))]
      })
      setNextOffset(data.nextOffset ?? null)
    } catch (err) {
      if (id === request.current) setError(err instanceof Error ? err.message : 'Could not load more films')
    } finally {
      if (id === request.current) {
        loadingMore.current = false
        setLoading(false)
      }
    }
  }, [nextOffset, query])

  useEffect(() => {
    if (moreSignal) loadMore()
    // Only a new signal from the screen asks for more.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moreSignal])

  async function rate(film: FilmItem, reaction: Reaction) {
    const previous = film.myRating
    setFilms((list) => list.map((f) => (f.id === film.id ? { ...f, myRating: reaction } : f)))
    try {
      await apiFetch(`/movies/${film.id}/rate`, { method: 'POST', body: JSON.stringify({ reaction }) })
      // Seen it now: the server took it off the watchlist, so the bookmark follows.
      if (reaction !== 'skip' && isSaved(film.id)) refreshWatchlist().catch(() => null)
    } catch (err) {
      setFilms((list) => list.map((f) => (f.id === film.id ? { ...f, myRating: previous } : f)))
      setError(err instanceof Error ? err.message : 'Could not save rating')
    }
  }

  const searching = query.trim().length >= 2
  const heading = searching ? 'Results' : 'Films to rate'

  return (
    <View style={styles.wrap}>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Films, directors, actors, languages"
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
      <View style={{ gap: 2 }}>
        <Text style={type.h2}>{heading}</Text>
        {!searching && <Text style={type.small}>Films that split opinion first, so every answer tells your matches the most about you.</Text>}
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {loading && !films.length ? <ActivityIndicator color={colors.lime} style={{ marginTop: 24 }} /> : null}
      {!loading && searching && !films.length ? <Text style={type.small}>Nothing found for “{query.trim()}”. Tell us in Settings → Send feedback.</Text> : null}
      <View style={{ gap: 10 }}>
        {films.map((film) => (
          <FilmRow key={film.id} film={film} onRate={rate} showSave editorial />
        ))}
      </View>
      {loading && films.length > 0 ? <ActivityIndicator color={colors.lime} style={{ marginVertical: 12 }} /> : null}
      {!searching && !loading && nextOffset == null && films.length > 0 ? <Text style={[type.small, { textAlign: 'center' }]}>That&apos;s every film for now. Search for any other.</Text> : null}
      {!searching && !loading && !error && !films.length ? <Text style={type.small}>You&apos;ve rated every film in the catalog. Search for any other film.</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  search: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 13 },
  error: { color: colors.red }
})
