import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { FilmWall } from '../components/FilmWall'
import { SearchIdeas } from '../components/SearchIdeas'
import { Button, EmptyState, FormScroll, Poster } from '../components/ui'
import { apiFetch } from '../lib/api'
import { useAuth } from '../lib/auth'
import { forgetDraft, keepDraft, keptDraft } from '../lib/filmListDraft'
import { addFilm, filmsCount, handOver, LIST_FILMS, LIST_TITLE, moveFilm, type FilmList, type ListFilm } from '../lib/filmLists'
import { mergeAnswers, MIN_SEARCH, searchFilms } from '../lib/filmSearch'
import { haptic } from '../lib/haptics'
import { leave } from '../lib/leave'
import { linkIsBad } from '../lib/linkError'
import { outLabel } from '../lib/outDate'
import { useScreenSize } from '../lib/screenSize'
import { colors, fonts, radii, type } from '../lib/theme'
import type { FilmItem } from '../lib/types'

const EDGE = 16

// Make a film list, or change one (?code=). The title first, the films under it with their numbers, then films to add. A new list
// is kept on the phone until it is saved; a change that can't be saved stays on screen.
export default function FilmListEditor() {
  const params = useLocalSearchParams<{ code?: string }>()
  const code = params.code ? String(params.code) : ''
  const [saved, setSaved] = useState<FilmList | null>(null)
  const [problem, setProblem] = useState<'gone' | 'connection' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const router = useRouter()

  useEffect(() => {
    if (!code) return
    let live = true
    apiFetch<{ list: FilmList }>(`/lists/${encodeURIComponent(code)}`)
      .then(({ list }) => {
        if (!live) return
        if (list.mine) setSaved(list)
        else setProblem('gone')
      })
      .catch((err) => live && setProblem(linkIsBad(err) ? 'gone' : 'connection'))
    return () => {
      live = false
    }
  }, [code, attempt])

  if (!code) return <Editor key="new" code="" from={keptDraft() ?? { title: '', films: [] }} />
  if (saved) return <Editor key={code} code={code} from={saved} />
  return (
    <View style={styles.screen}>
      {problem === 'gone' ? (
        <EmptyState emoji="🎬" title="This list isn’t there any more" body="Your other lists are on the People page.">
          <Button title="Back to People" onPress={() => router.replace('/(tabs)/dating')} />
        </EmptyState>
      ) : problem ? (
        <EmptyState emoji="📡" title="Couldn’t load the list" body="Check your connection and try again.">
          <Button
            title="Try again"
            onPress={() => {
              setProblem(null)
              setAttempt((n) => n + 1)
            }}
          />
        </EmptyState>
      ) : (
        <ActivityIndicator color={colors.lime} style={{ marginTop: 60 }} />
      )}
    </View>
  )
}

function Editor({ code, from }: { code: string; from: { title: string; films: ListFilm[] } }) {
  const router = useRouter()
  const { user } = useAuth()
  const { width } = useScreenSize()
  const [title, setTitle] = useState(from.title)
  const [films, setFilms] = useState<ListFilm[]>(from.films)
  const [picked, setPicked] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // React state lands a frame late: a double tap must not make two lists.
  const inFlight = useRef(false)

  useEffect(() => {
    if (!code) keepDraft({ title, films })
  }, [code, title, films])

  const place = films.findIndex((film) => film.id === picked)
  const chosen = films[place]
  const full = films.length >= LIST_FILMS

  async function save() {
    if (inFlight.current) return
    // Said here at once, in the words the server would use.
    if (!title.trim()) return setError('Give your list a title.')
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      const body = JSON.stringify({ title, movieIds: films.map((film) => film.id) })
      const { list } = await apiFetch<{ list: FilmList }>(code ? `/lists/${encodeURIComponent(code)}` : '/lists', { method: code ? 'PUT' : 'POST', body })
      haptic.success()
      handOver(list)
      if (!code) forgetDraft()
      const page = { pathname: '/list', params: { code: list.code } } as const
      if (code) leave(router, page)
      else router.replace(page)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the list. Try again.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function remove() {
    Alert.alert('Delete this list?', 'It goes for your friends and for everyone who has the link. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (inFlight.current) return
          inFlight.current = true
          setBusy(true)
          setError('')
          try {
            await apiFetch(`/lists/${encodeURIComponent(code)}`, { method: 'DELETE' })
            router.dismissTo('/(tabs)/dating')
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not delete the list. Try again.')
          } finally {
            inFlight.current = false
            setBusy(false)
          }
        }
      }
    ])
  }

  return (
    <FormScroll style={styles.screen} contentContainerStyle={styles.content}>
      <TextInput
        style={styles.title}
        maxFontSizeMultiplier={1.4}
        value={title}
        onChangeText={(words) => {
          setTitle(words)
          setError('')
        }}
        placeholder="What is your list about?"
        placeholderTextColor={colors.faint}
        maxLength={LIST_TITLE}
        returnKeyType="done"
        accessibilityLabel="Title of the list"
      />
      {films.length ? <FilmWall films={films} width={Math.min(width, 560) - 2 * EDGE} picked={picked} onPick={(film) => setPicked(film.id === picked ? null : film.id)} /> : <Text style={styles.hint}>No films yet. Add the first one below.</Text>}
      {chosen ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.hint} accessibilityLiveRegion="polite">{chosen.title}: number {place + 1}</Text>
          <View style={styles.moves}>
            <Button title="Earlier" size="sm" variant="secondary" disabled={place === 0} onPress={() => setFilms(moveFilm(films, chosen.id, -1))} style={styles.move} />
            <Button title="Later" size="sm" variant="secondary" disabled={place === films.length - 1} onPress={() => setFilms(moveFilm(films, chosen.id, 1))} style={styles.move} />
            <Button
              title="Take out"
              size="sm"
              variant="danger"
              onPress={() => {
                setFilms(films.filter((film) => film.id !== chosen.id))
                setPicked(null)
              }}
              style={styles.move}
            />
          </View>
        </View>
      ) : films.length ? (
        <Text style={styles.hint}>Tap a film to move it or take it out.</Text>
      ) : null}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      {films.length > 0 && <Button title={`Done · ${filmsCount(films.length)}`} icon="checkmark" loading={busy} disabled={busy} onPress={save} />}
      {full ? (
        <Text style={styles.hint}>A list holds up to {LIST_FILMS} films. Take one out to add another.</Text>
      ) : (
        <AddFilms
          ideas={user?.topFilms}
          taken={films}
          onAdd={(film) => {
            haptic.select()
            setError('')
            setFilms((now) => addFilm(now, film))
          }}
        />
      )}
      {!!code && <Button title="Delete this list" icon="trash-outline" variant="danger" disabled={busy} onPress={remove} />}
    </FormScroll>
  )
}

const asListFilm = ({ id, title, year, genres, origin_language, upcoming, ...film }: FilmItem & { poster_url?: string | null }): ListFilm => ({
  id, title, year, genres, origin_language, poster_url: film.poster_url ?? null, ...(upcoming ? { upcoming } : {})
})

/** Films to add: what people like now, or what someone searches for. Films that aren't out yet too. */
function AddFilms({ taken, onAdd, ideas }: { taken: ListFilm[]; onAdd: (film: ListFilm) => void; ideas: Parameters<typeof SearchIdeas>[0]['films'] }) {
  const [query, setQuery] = useState('')
  const q = query.trim()
  const searching = q.length >= MIN_SEARCH
  // Each answer is kept with what it answers, so a slow one never shows for a newer search.
  const [found, setFound] = useState<{ q: string; films: FilmItem[]; looking: boolean; failed?: boolean } | null>(null)
  const [popular, setPopular] = useState<FilmItem[] | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    apiFetch<{ films: FilmItem[] }>('/movies/top?limit=20&fresh=1')
      .then((data) => live && setPopular(data.films || []))
      .catch(() => live && setPopular((now) => now ?? []))
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (q.length < MIN_SEARCH) return
    return searchFilms(
      (path) => apiFetch(path),
      q,
      ({ films, looking }) => setFound((was) => ({ q, looking, films: was?.q === q && !was.failed ? mergeAnswers(was.films, films) : films })),
      () => setFound({ q, films: [], looking: false, failed: true })
    )
  }, [q, attempt])

  const answer = searching ? (found?.q === q ? found : null) : popular && { films: popular, looking: false, failed: false }
  const on = new Set(taken.map((film) => film.id))
  const films = (answer?.films || []).filter((film) => !on.has(film.id))
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.label}>Add films</Text>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.search}
          maxFontSizeMultiplier={1.5}
          value={query}
          onChangeText={setQuery}
          placeholder="Film, director or actor"
          maxLength={60}
          placeholderTextColor={colors.faint}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search films to add"
        />
      </View>
      <SearchIdeas query={query} onSearch={setQuery} films={ideas} edge={EDGE} />
      {!answer ? <ActivityIndicator color={colors.lime} /> : null}
      {answer?.failed ? (
        <>
          <Text style={styles.error}>Could not load films. Check your connection.</Text>
          <Button title="Try again" size="sm" variant="secondary" onPress={() => { setFound(null); setAttempt((n) => n + 1) }} />
        </>
      ) : null}
      {answer?.looking ? <Text style={type.small}>Looking for more films…</Text> : null}
      {searching && answer && !answer.looking && !answer.failed && !films.length ? (
        <Text style={type.small}>{answer.films.length ? 'Everything found is on your list.' : 'No films found. Try another spelling.'}</Text>
      ) : null}
      {films.map((film) => (
        <Pressable key={film.id} onPress={() => onAdd(asListFilm(film))} accessibilityRole="button" accessibilityLabel={`Add ${film.title}${film.year ? `, ${film.year}` : ''}`} style={({ pressed }) => [styles.add, pressed && { opacity: 0.7 }]}>
          <Poster film={film} width={44} height={64} variant="thumb" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.addTitle} numberOfLines={2}>{film.title}</Text>
            <Text style={type.small} numberOfLines={1}>{[film.upcoming ? outLabel(film.upcoming) : film.year, film.origin_language].filter(Boolean).join(' · ')}</Text>
          </View>
          <Ionicons name="add" size={26} color={colors.lime} />
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: EDGE, paddingBottom: 48, gap: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { backgroundColor: colors.cardHigh, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 12, minHeight: 52, fontFamily: fonts.bold, fontSize: 19, color: colors.text },
  hint: { ...type.small, textAlign: 'center' },
  moves: { flexDirection: 'row', gap: 8 },
  move: { flex: 1 },
  error: { color: colors.red, fontSize: 14, textAlign: 'center' },
  label: { ...type.label, marginTop: 4 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 48 },
  search: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  addTitle: { fontFamily: fonts.semi, fontSize: 16, lineHeight: 20, color: colors.text }
})
