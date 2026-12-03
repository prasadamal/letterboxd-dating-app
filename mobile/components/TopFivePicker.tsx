import { Ionicons } from '@expo/vector-icons'
import { useEffect, useRef, useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { apiFetch } from '../lib/api'
import { colors, radii, type } from '../lib/theme'
import type { FilmItem, TopFilm, User } from '../lib/types'
import { FilmRow } from './FilmRow'
import { TOP_FIVE, TopFiveRow } from './TopFiveRow'
import { Button } from './ui'

type Props = { user: User; onSaved: () => Promise<void> | void }

// The films a member's row shows. Before the top list, a profile only had one favourite.
export function currentTopFilms(user: User): TopFilm[] {
  if (user.topFilms?.length) return user.topFilms
  const fav = user.favorite
  return fav?.id ? [{ id: fav.id, title: fav.name || fav.title || '', year: fav.year, genres: fav.genres }] : []
}

// "Your Top Five": pick up to five favourite films, number one first. Favourites in common count most in
// matching. Each change saves the whole list; a failed save keeps the list you had.
export function TopFivePicker({ user, onSaved }: Props) {
  const insets = useSafeAreaInsets()
  const films = currentTopFilms(user)
  const [slot, setSlot] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<FilmItem[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // Same-tick double taps must not send two saves (React state updates too late to stop them).
  const busy = useRef(false)

  useEffect(() => {
    if (slot === null || query.trim().length < 2) {
      setResults([])
      return
    }
    let live = true
    const timer = setTimeout(() => {
      apiFetch<{ films: FilmItem[] }>(`/movies/search?q=${encodeURIComponent(query.trim())}`)
        .then((data) => live && setResults(data.films || []))
        .catch(() => live && setResults([]))
    }, 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [slot, query])

  async function save(ids: number[]) {
    if (busy.current) return false
    busy.current = true
    setSaving(true)
    setError('')
    try {
      await apiFetch('/users/top-films', { method: 'PUT', body: JSON.stringify({ movieIds: ids }) })
      await onSaved()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your Top Five. Try again.')
      return false
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  function closeSearch() {
    setSlot(null)
    setQuery('')
    setResults([])
  }

  async function pick(film: FilmItem) {
    if (slot === null) return
    const ids = films.map((f) => f.id)
    const existing = ids.indexOf(film.id)
    if (existing !== -1) ids.splice(existing, 1) // Picking a film that is already in the list moves it.
    const at = Math.min(slot, ids.length)
    if (at < ids.length && existing === -1) ids[at] = film.id
    else ids.splice(at, 0, film.id)
    if (await save(ids.slice(0, TOP_FIVE))) closeSearch()
  }

  const remove = (index: number) => save(films.filter((_, i) => i !== index).map((f) => f.id))

  return (
    <View style={styles.block}>
      <TopFiveRow films={films} slots onPressSlot={(index) => setSlot(Math.min(index, films.length))} onRemove={remove} disabled={saving} />
      <Text style={type.small}>
        Tap a poster to change it. Your Top Five counts most in every match: people who share your favourites are shown to you first.
      </Text>
      {!!error && slot === null && <Text style={styles.error}>{error}</Text>}

      <Modal visible={slot !== null} animationType="slide" onRequestClose={closeSearch}>
        <View style={[styles.modal, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 8 }]}>
          <Text style={type.h1}>{slot === 0 ? 'Your number one' : `Film number ${(slot ?? 0) + 1}`}</Text>
          <Text style={type.small}>
            {slot === 0
              ? 'Your all-time favourite. Sharing it with someone counts most of all.'
              : 'One of your five favourite films. Every one you share with someone lifts your match.'}
          </Text>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search a film, director or actor"
              placeholderTextColor={colors.faint}
              autoFocus
              autoCorrect={false}
            />
          </View>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
            {results.map((film) => (
              <FilmRow key={film.id} film={film} onPick={saving ? undefined : pick} pickLabel="This one" />
            ))}
            {query.trim().length >= 2 && !results.length && (
              <Text style={type.small}>Not in our catalog yet. Tell us in Settings → Send feedback.</Text>
            )}
          </ScrollView>
          <Button title="Cancel" variant="ghost" onPress={closeSearch} disabled={saving} />
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: 12, paddingTop: 6 },
  modal: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20, gap: 12 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  search: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 13, fontFamily: 'Inter_400Regular' },
  error: { color: colors.red }
})
