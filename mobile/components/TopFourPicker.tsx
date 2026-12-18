import { Ionicons } from '@expo/vector-icons'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'
import { apiFetch } from '../lib/api'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii, type } from '../lib/theme'
import { EMPTY_TOP_FOUR, nextQuestion, togglePick, topFourBody, topFourComplete, undoLast, type PickKind, type TopFour } from '../lib/topFour'
import type { FilmItem, TopFilm } from '../lib/types'
import { Button, Poster } from './ui'

type Props = {
  picks: TopFour
  onChange: (picks: TopFour) => void
  // Called after the four are saved.
  onSaved: () => Promise<void> | void
}

const KIND_COPY: Record<PickKind, { row: string; icon: 'heart' | 'thumbs-down'; color: string; tint: string }> = {
  loved: { row: 'Films you love', icon: 'heart', color: colors.lime, tint: 'rgba(255,113,91,0.18)' },
  hated: { row: 'Films you can’t stand', icon: 'thumbs-down', color: colors.violet, tint: 'rgba(148,131,230,0.2)' }
}

const PAGE = 9

const toTop = (film: FilmItem | TopFilm): TopFilm => ({
  id: film.id,
  title: film.title,
  year: film.year,
  genres: film.genres,
  origin_language: film.origin_language ?? null,
  poster_url: 'poster_url' in film ? film.poster_url : null
})

const posterFilm = (film: TopFilm) => ({ ...film, origin_language: film.origin_language ?? undefined })

// The sign-up's last step, one thing at a time: a page that explains the four (people expect a "top four"
// to be four favourites), then four short questions (two films you love, two you can't stand), then the
// four in two rows to check before saving. Films come from a random mix from everywhere, or from search.
export function TopFourPicker({ picks, onChange, onSaved }: Props) {
  const { width } = useWindowDimensions()
  const [intro, setIntro] = useState(() => picks.loved.length + picks.hated.length === 0)
  const [shuffle, setShuffle] = useState(0)
  const [page, setPage] = useState(0)
  // Each answer is kept with what it answers, so a slow one never shows for a newer shuffle or search.
  const [starter, setStarter] = useState<{ shuffle: number; films: TopFilm[] } | null>(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ q: string; films: FilmItem[] } | null>(null)
  const films = starter?.films || []
  const loading = starter?.shuffle !== shuffle
  const q = query.trim()
  const searching = q.length >= 2
  const results = searching && found?.q === q ? found.films : []
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // A double tap on Finish must not save twice.
  const busy = useRef(false)

  useEffect(() => {
    let live = true
    apiFetch<{ films: TopFilm[] }>(`/movies/starter-picks?shuffle=${shuffle}`)
      .then((data) => live && setStarter({ shuffle, films: data.films || [] }))
      .catch(() => {
        if (!live) return
        setStarter({ shuffle, films: [] })
        setError('Couldn’t load films. Search instead, or try again.')
      })
    return () => {
      live = false
    }
  }, [shuffle])

  useEffect(() => {
    if (q.length < 2) return
    let live = true
    const timer = setTimeout(() => {
      apiFetch<{ films: FilmItem[] }>(`/movies/search?q=${encodeURIComponent(q)}`)
        .then((data) => live && setFound({ q, films: data.films || [] }))
        .catch(() => live && setFound({ q, films: [] }))
    }, 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [q])

  const question = nextQuestion(picks)
  const taken = new Set([...picks.loved, ...picks.hated].map((f) => f.id))
  const fresh = films.filter((f) => !taken.has(f.id))

  function choose(film: TopFilm) {
    if (!question || saving) return
    const { picks: next, result } = togglePick(picks, question.kind, film)
    if (result !== 'added') return
    haptic.select()
    setError('')
    setQuery('')
    onChange(next)
  }

  function otherFilms() {
    if ((page + 2) * PAGE > fresh.length) {
      setPage(0)
      setShuffle((n) => n + 1)
    } else setPage((p) => p + 1)
  }

  function back() {
    setError('')
    setQuery('')
    if (picks.loved.length + picks.hated.length === 0) setIntro(true)
    else onChange(undoLast(picks))
  }

  function startAgain() {
    setError('')
    onChange(EMPTY_TOP_FOUR)
    setIntro(true)
  }

  async function save() {
    if (busy.current || !topFourComplete(picks)) return
    busy.current = true
    setSaving(true)
    setError('')
    try {
      await apiFetch('/users/film-picks', { method: 'PUT', body: JSON.stringify(topFourBody(picks)) })
      haptic.success()
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save your four. Try again.')
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const room = Math.min(width, 560) - 48
  const gridWidth = Math.floor((room - 2 * 10) / 3)
  const rowWidth = Math.min(132, Math.floor((room - 10) / 2))

  const row = (kind: PickKind, list: TopFilm[]) => {
    const copy = KIND_COPY[kind]
    return (
      <View style={styles.row} accessible accessibilityLabel={`${copy.row}: ${list.map((f) => f.title).join(' and ')}`}>
        <View style={styles.rowHead}>
          <Ionicons name={copy.icon} size={16} color={copy.color} />
          <Text style={[styles.rowLabel, { color: copy.color }]}>{copy.row}</Text>
        </View>
        <View style={styles.rowPosters}>
          {list.map((film) => (
            <View key={film.id} style={{ width: rowWidth }}>
              <Poster film={posterFilm(film)} width={rowWidth} />
              <Text style={styles.filmTitle} numberOfLines={2}>
                {film.title}
              </Text>
            </View>
          ))}
        </View>
      </View>
    )
  }

  // 1. What the top four is, with an example from the mix: two loved, two can't stand.
  if (intro) {
    const example = films.slice(0, 4)
    return (
      <View style={styles.wrap}>
        <Text style={type.h1} accessibilityRole="header">
          Your top four is two films you love and two you can&apos;t stand
        </Text>
        {loading ? (
          <ActivityIndicator color={colors.lime} style={{ marginVertical: 24 }} />
        ) : (
          example.length === 4 && (
            <>
              {row('loved', example.slice(0, 2))}
              {row('hated', example.slice(2, 4))}
            </>
          )
        )}
        <Text style={type.body}>
          We think a great match isn&apos;t only about the films you both love. The films you both can&apos;t stand say just as much about your taste, and so do the places where you differ.
        </Text>
        <Button
          title="Pick my four"
          icon="arrow-forward"
          onPress={() => {
            setError('')
            setIntro(false)
          }}
        />
      </View>
    )
  }

  // 3. All four in: loved films in one row, can't-stand films in another, then save.
  if (!question) {
    return (
      <View style={styles.wrap}>
        <Text style={type.h1} accessibilityRole="header">
          Your top four
        </Text>
        {row('loved', picks.loved)}
        {row('hated', picks.hated)}
        <Text style={type.small}>Looks right? You can change these any time from your profile.</Text>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Button title="Finish" icon="checkmark" onPress={save} loading={saving} />
        <Button title="Start again" variant="ghost" onPress={startAgain} disabled={saving} />
      </View>
    )
  }

  // 2. One question at a time.
  const copy = KIND_COPY[question.kind]
  const list: TopFilm[] = searching ? results.map(toTop).filter((f) => !taken.has(f.id)) : fresh.slice(page * PAGE, page * PAGE + PAGE)

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        <Pressable
          onPress={back}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={question.step === 1 ? 'Back to what the top four is' : 'Back, undo the last film'}
          style={styles.backBtn}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={type.small}>{question.step} of 4</Text>
      </View>

      <View style={styles.qHead}>
        <View style={[styles.qIcon, { backgroundColor: copy.tint }]}>
          <Ionicons name={copy.icon} size={22} color={copy.color} />
        </View>
        <Text style={[type.h2, styles.qTitle, { color: copy.color }]} accessibilityRole="header">
          {question.title}
        </Text>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Search any film"
          placeholderTextColor={colors.faint}
          autoCorrect={false}
          accessibilityLabel="Search films"
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>

      {loading && !searching ? (
        <ActivityIndicator color={colors.lime} style={{ marginTop: 24 }} />
      ) : (
        <View style={styles.grid}>
          {list.map((film) => (
            <Pressable
              key={film.id}
              onPress={() => choose(film)}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={`${film.title}${film.year ? `, ${film.year}` : ''}`}
              style={({ pressed }) => [{ width: gridWidth }, pressed && { opacity: 0.8 }]}
            >
              <Poster film={posterFilm(film)} width={gridWidth} />
              <Text style={styles.filmTitle} numberOfLines={2}>
                {film.title}
              </Text>
            </Pressable>
          ))}
          {searching && found?.q === q && !list.length && <Text style={type.small}>Nothing yet. Try the original title, a director or a star.</Text>}
        </View>
      )}

      {!searching && !loading && (
        <Pressable onPress={otherFilms} accessibilityRole="button" hitSlop={8} style={styles.moreBtn}>
          <Text style={styles.moreText}>Show other films</Text>
        </Pressable>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backBtn: { width: 32, height: 32, justifyContent: 'center' },
  qHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  qTitle: { flex: 1 },
  row: { gap: 8 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowLabel: { fontFamily: fonts.bodySemi, fontSize: 14 },
  rowPosters: { flexDirection: 'row', gap: 10 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  search: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 13, fontFamily: 'Inter_400Regular' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  filmTitle: { color: colors.text, fontSize: 12, marginTop: 6, fontFamily: 'Inter_400Regular' },
  moreBtn: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  moreText: { color: colors.muted, fontSize: 14, textDecorationLine: 'underline' },
  error: { color: colors.red }
})
