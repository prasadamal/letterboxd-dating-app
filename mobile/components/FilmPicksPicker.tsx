import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useRef, useState } from 'react'
import { Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { apiFetch } from '../lib/api'
import { loadDiaryWithRatings } from '../lib/diary'
import { EVERYTHING, tastePath } from '../lib/filmTaste'
import { mergeAnswers, MIN_SEARCH, searchFilms } from '../lib/filmSearch'
import { pickSuggestions } from '../lib/pickSuggestions'
import { colors, radii, type } from '../lib/theme'
import type { FilmItem, TopFilm, User } from '../lib/types'
import { FilmRow } from './FilmRow'
import { FilmPicksRow, HATED_PICKS, LOVED_PICKS, type PickKind } from './FilmPicksRow'
import { Button, KeyboardRoom, onceKeyboardIsGone, useKeyboardOpen } from './ui'

type Props = { user: User; onSaved: () => Promise<void> | void }
type Picks = { loved: TopFilm[]; hated: TopFilm[] }

// The films a member loves most. Before picks, a profile only had one favourite.
export function currentTopFilms(user: User): TopFilm[] {
  if (user.topFilms?.length) return user.topFilms.slice(0, LOVED_PICKS)
  const fav = user.favorite
  return fav?.id ? [{ id: fav.id, title: fav.name || fav.title || '', year: fav.year, genres: fav.genres }] : []
}

export function currentPicks(user: User): Picks {
  return { loved: currentTopFilms(user), hated: (user.hatedFilms || []).slice(0, HATED_PICKS) }
}

const asItem = (film: TopFilm): FilmItem => ({ ...film, year: film.year ?? 0, genres: film.genres ?? [], origin_language: film.origin_language ?? undefined, tags: [], myRating: null })

const COPY: Record<PickKind, { title: (index: number) => string; body: string; pickLabel: string }> = {
  loved: {
    title: (index) => (index === 0 ? 'The film you love most' : 'Another film you love'),
    body: 'Someone who loves it too goes to the front of your deck.',
    pickLabel: 'Love it'
  },
  hated: {
    title: () => 'A film you can’t stand',
    body: 'Hating the same film says as much as loving one. Pick one you really can’t stand, famous ones especially.',
    pickLabel: 'Can’t stand it'
  }
}

// "Your picks": two films you love most and two you can't stand. Shared picks, loved or hated, count
// most in matching. Each change saves both lists; a failed save keeps the picks you had.
export function FilmPicksPicker({ user, onSaved }: Props) {
  const insets = useSafeAreaInsets()
  const typing = useKeyboardOpen()
  const picks = currentPicks(user)
  const [editing, setEditing] = useState<{ kind: PickKind; index: number } | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<FilmItem[]>([])
  // Where the search for what is typed stands. "Not in our catalog" is only said once the server has said so.
  const [search, setSearch] = useState<'asking' | 'looking' | 'done' | 'failed'>('asking')
  const [tries, setTries] = useState(0)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // Same-tick double taps must not send two saves (React state updates too late to stop them).
  const busy = useRef(false)
  const searchBox = useRef<TextInput>(null)
  // Films to choose from before typing: your own diary and ratings first, then well-known films.
  const [suggested, setSuggested] = useState<{ kind: PickKind; films: FilmItem[] } | null>(null)
  const slot = editing ? `${editing.kind}:${editing.index}` : null

  useEffect(() => {
    if (editing === null) return
    const kind = editing.kind
    // Neither list's films: one you can't stand is no suggestion for a film you love.
    const taken = [...picks.loved, ...picks.hated].map((f) => f.id)
    let live = true
    Promise.all([
      loadDiaryWithRatings(user.id).catch(() => ({ entries: [], rated: [] })),
      apiFetch<{ films: TopFilm[] }>(tastePath(EVERYTHING, 0)).then((d) => d.films || []).catch(() => [])
    ]).then(([diary, starter]) => {
      if (live) setSuggested({ kind, films: pickSuggestions(kind, diary.entries, diary.rated, starter, taken).map(asItem) })
    })
    return () => {
      live = false
    }
    // Loaded each time the picker opens for a slot; the picks themselves change only by saving, which closes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot, user.id])

  useEffect(() => {
    if (editing === null || query.trim().length < MIN_SEARCH) {
      setResults([])
      return
    }
    let first = true
    setSearch('asking')
    return searchFilms(
      (path) => apiFetch(path),
      query,
      ({ films, looking }) => {
        setResults(first ? films : (shown) => mergeAnswers(shown, films))
        first = false
        setSearch(looking ? 'looking' : 'done')
      },
      () => {
        setResults([])
        setSearch('failed')
      }
    )
  }, [editing, query, tries])

  async function save(next: { loved: number[]; hated: number[] }) {
    if (busy.current) return false
    busy.current = true
    setSaving(true)
    setError('')
    try {
      await apiFetch('/users/film-picks', { method: 'PUT', body: JSON.stringify(next) })
      await onSaved()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your picks. Try again.')
      return false
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  // On Android `autoFocus` brings the cursor without its keyboard, because it asks for it before the window can have one.
  function startTyping() {
    if (Platform.OS === 'android') setTimeout(() => searchBox.current?.focus(), 250)
  }

  function closeSearch() {
    setEditing(null)
    setQuery('')
    setResults([])
    setSuggested(null)
  }

  const ids = (films: TopFilm[]) => films.map((f) => f.id)

  async function pick(film: FilmItem) {
    if (!editing) return
    const { kind, index } = editing
    const max = kind === 'loved' ? LOVED_PICKS : HATED_PICKS
    // A film can only be in one list: picking it here takes it out of the other one.
    const other = ids(kind === 'loved' ? picks.hated : picks.loved).filter((id) => id !== film.id)
    const list = ids(kind === 'loved' ? picks.loved : picks.hated)
    const existing = list.indexOf(film.id)
    if (existing !== -1) list.splice(existing, 1) // Picking a film already in this list moves it.
    const at = Math.min(index, list.length)
    if (at < list.length && existing === -1) list[at] = film.id
    else list.splice(at, 0, film.id)
    const mine = list.slice(0, max)
    const next = kind === 'loved' ? { loved: mine, hated: other } : { loved: other, hated: mine }
    if (await save(next)) closeSearch()
  }

  const remove = (kind: PickKind, index: number) => {
    const loved = ids(picks.loved)
    const hated = ids(picks.hated)
    ;(kind === 'loved' ? loved : hated).splice(index, 1)
    return save({ loved, hated })
  }

  const copy = editing ? COPY[editing.kind] : null
  // Before typing: the suggestions for the slot being picked.
  const offered = query.trim().length < MIN_SEARCH && suggested && editing && suggested.kind === editing.kind ? suggested.films : null
  const missing = LOVED_PICKS - picks.loved.length + (HATED_PICKS - picks.hated.length)

  return (
    <View style={styles.block}>
      <FilmPicksRow
        loved={picks.loved}
        hated={picks.hated}
        slots
        onPressSlot={(kind, index) =>
          onceKeyboardIsGone(() => setEditing({ kind, index: Math.min(index, (kind === 'loved' ? picks.loved : picks.hated).length) }))
        }
        onRemove={remove}
        disabled={saving}
      />
      <Text style={type.small}>
        {missing
          ? 'Tap a slot to pick. People who share a film you love, or one you can’t stand, are shown to you first.'
          : 'Tap a poster to change it. Shared picks count most in every match, loved or hated.'}
      </Text>
      {!!error && editing === null && <Text style={styles.error}>{error}</Text>}

      <Modal visible={editing !== null} animationType="slide" onShow={startTyping} onRequestClose={closeSearch}>
        <KeyboardRoom offset={0} style={styles.modal}>
          <View style={[styles.modalBody, { paddingTop: insets.top + 16, paddingBottom: (typing ? 0 : insets.bottom) + 8 }]}>
            <View style={styles.modalHead}>
              <View style={[styles.kindIcon, editing?.kind === 'hated' && styles.kindIconHated]}>
                <Ionicons name={editing?.kind === 'hated' ? 'thumbs-down' : 'heart'} size={18} color={colors.onLime} />
              </View>
              <Text style={[type.h1, { flex: 1 }]}>{copy?.title(editing?.index ?? 0)}</Text>
            </View>
            <Text style={type.small}>{copy?.body}</Text>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color={colors.muted} />
              <TextInput
                ref={searchBox}
                style={styles.search}
                maxFontSizeMultiplier={1.5}
                value={query}
                onChangeText={setQuery}
                placeholder="Film, director or actor"
                maxLength={60}
                placeholderTextColor={colors.faint}
                autoFocus={Platform.OS !== 'android'}
                autoCorrect={false}
                accessibilityLabel="Search films"
              />
            </View>
            {!!error && <Text style={styles.error}>{error}</Text>}
            <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
              {offered ? (
                <>
                  {offered.length ? <Text style={type.label}>Suggestions</Text> : null}
                  {offered.map((film) => (
                    <FilmRow key={film.id} film={film} onPick={saving ? undefined : pick} pickLabel={copy?.pickLabel ?? 'This one'} />
                  ))}
                </>
              ) : null}
              {results.map((film) => (
                <FilmRow key={film.id} film={film} onPick={saving ? undefined : pick} pickLabel={copy?.pickLabel ?? 'This one'} />
              ))}
              {query.trim().length >= MIN_SEARCH && !results.length ? (
                search === 'failed' ? (
                  <>
                    <Text style={type.small}>Could not search. Check your connection.</Text>
                    <Button title="Try again" variant="ghost" onPress={() => setTries((n) => n + 1)} />
                  </>
                ) : (
                  <Text style={type.small}>{search === 'done' ? 'Not in our catalog yet. Tell us in Settings → Send feedback.' : search === 'looking' ? 'Looking for more films…' : 'Searching…'}</Text>
                )
              ) : null}
            </ScrollView>
            <Button title="Cancel" variant="ghost" onPress={closeSearch} disabled={saving} />
          </View>
        </KeyboardRoom>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: 12, paddingTop: 6 },
  modal: { backgroundColor: colors.bg },
  modalBody: { flex: 1, paddingHorizontal: 20, gap: 12 },
  modalHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kindIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  kindIconHated: { backgroundColor: colors.violet },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  search: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, paddingVertical: 13, fontFamily: 'Inter_400Regular' },
  error: { color: colors.red }
})
