import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native'
import { apiFetch } from '../lib/api'
import { useDragClosesKeyboard } from '../lib/dragClosesKeyboard'
import { EVERYTHING, tasteLabel, tastePath, type FilmTaste } from '../lib/filmTaste'
import { mergeAnswers, MIN_SEARCH, searchFilms } from '../lib/filmSearch'
import { haptic } from '../lib/haptics'
import { useScreenSize } from '../lib/screenSize'
import { colors, fonts, radii, type } from '../lib/theme'
import { nextQuestion, replacePick, rowsLayout, togglePick, topFourBody, topFourComplete, undoLast, type PickKind, type TopFour } from '../lib/topFour'
import type { FilmItem, TopFilm } from '../lib/types'
import { TasteChooser } from './TasteChooser'
import { Button, Poster } from './ui'

type Props = {
  picks: TopFour
  onChange: (picks: TopFour) => void
  // Called after the four are saved.
  onSaved: () => Promise<void> | void
}

const KIND_COPY: Record<PickKind, { row: string; short: string; icon: 'heart' | 'thumbs-down'; color: string; tint: string }> = {
  loved: { row: 'Films you love', short: 'You love', icon: 'heart', color: colors.lime, tint: 'rgba(255,113,91,0.18)' },
  hated: { row: 'Films you can’t stand', short: 'You can’t stand', icon: 'thumbs-down', color: colors.violet, tint: 'rgba(148,131,230,0.2)' }
}

const GAP = 10
// How many films to choose from at a time.
const TOP = 10

const toTop = (film: FilmItem | TopFilm): TopFilm => ({
  id: film.id,
  title: film.title,
  year: film.year,
  genres: film.genres,
  origin_language: film.origin_language ?? null,
  poster_url: 'poster_url' in film ? film.poster_url : null
})

const posterFilm = (film: TopFilm) => ({ ...film, origin_language: film.origin_language ?? undefined })

// The sign-up's last step, one thing at a time: which languages and genres they watch, a page that explains the four
// (people expect a "top four" to be four favourites), then four short questions (two films you love, two you can't
// stand), then the four in two rows to check before saving. Films come ten at a time from the languages and genres they
// chose, or from a mix with something for every kind of film fan (server/lib/films/starterPicks.js), or from search.
// Every screen fits without scrolling except the languages and genres on a small phone and the list of films to choose
// from, which scrolls under the fixed question and search box.
export function TopFourPicker({ picks, onChange, onSaved }: Props) {
  const { width } = useScreenSize()
  const [intro, setIntro] = useState(() => picks.loved.length + picks.hated.length === 0)
  // What they watch: asked first, and again from the films ("Hindi · Comedy").
  const [taste, setTaste] = useState<FilmTaste>(EVERYTHING)
  const [choosing, setChoosing] = useState(intro)
  const [shuffle, setShuffle] = useState(0)
  // Which ten of the films the server sent.
  const [page, setPage] = useState(0)
  const [rowsBox, setRowsBox] = useState({ w: 0, h: 0 })
  const listRef = useRef<ScrollView>(null)
  const dragClosesKeyboard = useDragClosesKeyboard()
  // Each answer is kept with what it answers, so a slow one never shows for a newer choice or search.
  const path = tastePath(taste, shuffle)
  const [starter, setStarter] = useState<{ path: string; films: TopFilm[] } | null>(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ q: string; films: FilmItem[]; looking: boolean; failed?: boolean } | null>(null)
  const films = starter?.films || []
  const loading = starter?.path !== path
  const q = query.trim()
  const searching = q.length >= MIN_SEARCH
  // A film that isn't out yet can't be one you love or can't stand.
  const results = searching && found?.q === q ? found.films.filter((f) => !f.upcoming) : []
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // The film being changed from the check screen; the four stay as they are until another one is picked.
  const [changing, setChanging] = useState<{ kind: PickKind; index: number } | null>(null)
  // A double tap on Save must not save twice.
  const busy = useRef(false)

  useEffect(() => {
    if (choosing) return
    let live = true
    apiFetch<{ films: TopFilm[] }>(path)
      .then((data) => live && setStarter({ path, films: data.films || [] }))
      .catch(() => {
        if (!live) return
        setStarter({ path, films: [] })
        setError('Couldn’t load films. Search instead, or try again.')
      })
    return () => {
      live = false
    }
  }, [path, choosing])

  useEffect(() => {
    if (q.length < MIN_SEARCH) return
    return searchFilms(
      (path) => apiFetch(path),
      q,
      ({ films: next, looking }) => setFound((was) => ({ q, looking, films: was?.q === q ? mergeAnswers(was.films, next) : next })),
      () => setFound({ q, films: [], looking: false, failed: true })
    )
  }, [q])

  const change = changing && picks[changing.kind][changing.index] ? changing : null
  const question = change ? { kind: change.kind, title: change.kind === 'loved' ? 'A film you love' : 'A film you can’t stand', step: 0 } : nextQuestion(picks)
  const taken = new Set([...picks.loved, ...picks.hated].map((f) => f.id))
  const fresh = films.filter((f) => !taken.has(f.id))

  // A pick shortens the list: never past its last page.
  const shown = Math.min(page, Math.max(0, Math.ceil(fresh.length / TOP) - 1))

  function choose(film: TopFilm) {
    if (!question || saving) return
    const { picks: next, result } = change ? { picks: replacePick(picks, change.kind, change.index, film), result: 'added' } : togglePick(picks, question.kind, film)
    if (result !== 'added') return
    haptic.select()
    setError('')
    setQuery('')
    setChanging(null)
    onChange(next)
  }

  function otherFilms() {
    if ((shown + 1) * TOP < fresh.length) setPage(shown + 1)
    else {
      setPage(0)
      setShuffle((n) => n + 1)
    }
    listRef.current?.scrollTo({ y: 0, animated: false })
  }

  function back() {
    setError('')
    setQuery('')
    if (change) setChanging(null)
    else if (picks.loved.length + picks.hated.length === 0) setIntro(true)
    else onChange(undoLast(picks))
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
  const gridWidth = Math.floor((room - 2 * GAP) / 3)
  const measure = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout
    setRowsBox((box) => (Math.abs(box.w - w) < 1 && Math.abs(box.h - h) < 1 ? box : { w, h }))
  }

  // On the check screen (`editable`) each poster is a button that changes that film.
  const row = (kind: PickKind, list: TopFilm[], poster: number, short: boolean, editable: boolean) => {
    const copy = KIND_COPY[kind]
    return (
      <View style={styles.row} accessible={!editable} accessibilityLabel={editable ? undefined : `${copy.row}: ${list.map((f) => f.title).join(' and ')}`}>
        <View style={styles.rowHead}>
          <Ionicons name={copy.icon} size={16} color={copy.color} />
          <Text style={[styles.rowLabel, { color: copy.color }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
            {short ? copy.short : copy.row}
          </Text>
        </View>
        <View style={styles.rowPosters}>
          {list.map((film, index) => {
            const picture = (
              <>
                <Poster film={posterFilm(film)} width={poster} />
                <Text style={styles.filmTitle} numberOfLines={2} maxFontSizeMultiplier={1.2}>
                  {film.title}
                </Text>
              </>
            )
            if (!editable) {
              return (
                <View key={film.id} style={{ width: poster }}>
                  {picture}
                </View>
              )
            }
            return (
              <Pressable
                key={film.id}
                onPress={() => {
                  haptic.tap()
                  setError('')
                  setQuery('')
                  setChanging({ kind, index })
                }}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel={`${copy.short}: ${film.title}. Change`}
                style={({ pressed }) => [{ width: poster }, pressed && { opacity: 0.8 }]}
              >
                {picture}
                <View style={[styles.changeBadge, poster < 80 && styles.changeBadgeSmall]}>
                  <Ionicons name="pencil" size={poster < 80 ? 10 : 13} color={colors.onLime} />
                </View>
              </Pressable>
            )
          })}
        </View>
      </View>
    )
  }

  // Both rows in the space left on the screen (flex: 1), posters as big as fits.
  const rows = (loved: TopFilm[], hated: TopFilm[], editable = false) => {
    const { stacked, poster } = rowsLayout(rowsBox.w, rowsBox.h)
    return (
      <View style={styles.rowsBox} onLayout={measure}>
        {poster > 0 && (
          <View style={stacked ? styles.rowsStacked : styles.rowsAcross}>
            {row('loved', loved, poster, !stacked, editable)}
            {row('hated', hated, poster, !stacked, editable)}
          </View>
        )}
      </View>
    )
  }

  // 1. What they watch: the films to choose from start there.
  if (choosing) {
    return (
      <TasteChooser
        taste={taste}
        onChange={(next) => {
          setTaste(next)
          setShuffle(0)
          setPage(0)
        }}
        onDone={() => {
          setError('')
          setQuery('')
          setChoosing(false)
        }}
      />
    )
  }

  // 2. What the top four is, with an example from their films: two loved, two can't stand.
  if (intro) {
    const example = films.slice(0, 4)
    return (
      <View style={styles.wrap}>
        <Text style={type.h1} accessibilityRole="header">
          Your top four is two films you love and two you can’t stand
        </Text>
        {/* Every version of this box measures itself: the web keeps watching only a box measured from the start. */}
        {loading ? (
          <View style={styles.rowsBox} onLayout={measure}>
            <ActivityIndicator color={colors.lime} />
          </View>
        ) : example.length === 4 ? (
          rows(example.slice(0, 2), example.slice(2, 4))
        ) : (
          <View style={styles.rowsBox} onLayout={measure} />
        )}
        <Text style={type.body}>
          We think a great match isn’t only about the films you both love. The films you both can’t stand say just as much about your taste, and so do the places where you differ.
        </Text>
        <Button
          title="Pick my four"
          icon="arrow-forward"
          onPress={() => {
            setError('')
            setIntro(false)
          }}
        />
        <Button title="Change languages or genres" variant="ghost" size="sm" onPress={() => setChoosing(true)} />
      </View>
    )
  }

  // 4. All four in: loved films in one row, can't-stand films in another, then save.
  if (!question) {
    return (
      <View style={styles.wrap}>
        <Text style={type.h1} accessibilityRole="header">
          Your top four
        </Text>
        {rows(picks.loved, picks.hated, true)}
        <Text style={type.small}>Looks right? Tap a film to change it. You only do this once; later you can change them from your profile.</Text>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Button title="Save my four" icon="checkmark" onPress={save} loading={saving} />
        <Text style={[type.small, styles.next]}>Next: today’s ten films. Ten new ones come every day.</Text>
      </View>
    )
  }

  // 3. One question at a time.
  const copy = KIND_COPY[question.kind]
  const list: TopFilm[] = searching ? results.map(toTop).filter((f) => !taken.has(f.id)) : fresh.slice(shown * TOP, (shown + 1) * TOP)

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        <Pressable
          onPress={back}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={change ? 'Back to your top four' : question.step === 1 ? 'Back to what the top four is' : 'Back, undo the last film'}
          style={styles.backBtn}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={[type.small, { flexShrink: 1 }]} numberOfLines={1}>
          {change ? `Instead of ${picks[change.kind][change.index].title}` : `Your top four · ${question.step} of 4`}
        </Text>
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
          maxLength={60}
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

      {!searching && (
        <View style={styles.topTen}>
          <Text style={styles.topTenTitle} accessibilityRole="header">
            {shown || shuffle ? 'More for you' : 'Top 10 for you'}
          </Text>
          <Pressable onPress={() => setChoosing(true)} accessibilityRole="button" accessibilityLabel={`${tasteLabel(taste)}. Change`} hitSlop={8} style={styles.taste}>
            <Text style={styles.tasteText} numberOfLines={1}>
              {tasteLabel(taste)}
            </Text>
            <Ionicons name="options-outline" size={16} color={colors.lime} />
          </Pressable>
        </View>
      )}

      {loading && !searching ? (
        <View style={styles.listBox}>
          <ActivityIndicator color={colors.lime} style={{ marginTop: 24 }} />
        </View>
      ) : (
        // The only part of the sign-up that scrolls: the films to choose from.
        <ScrollView
          ref={listRef}
          style={styles.listBox}
          contentContainerStyle={styles.grid}
          keyboardShouldPersistTaps="handled"
          {...dragClosesKeyboard}
          showsVerticalScrollIndicator={false}
        >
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
              <Text style={styles.filmTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {film.title}
              </Text>
            </Pressable>
          ))}
          {searching && found?.q === q && found.looking && <Text style={type.small}>Looking for more films…</Text>}
          {searching && found?.q === q && !found.looking && !list.length && <Text style={type.small}>{found.failed ? 'Could not search. Check your connection and try again.' : 'Nothing yet. Try the original title, a director or a star.'}</Text>}
          {!searching && (
            // Beside the tenth film, which is alone in its row; else a row of its own.
            <Pressable onPress={otherFilms} accessibilityRole="button" style={({ pressed }) => [styles.moreBtn, list.length % 3 === 1 ? { width: gridWidth * 2 + GAP, height: Math.round(gridWidth * 1.45) } : styles.moreRow, pressed && { opacity: 0.8 }]}>
              <Ionicons name="arrow-forward-circle" size={24} color={colors.lime} />
              <Text style={styles.moreText}>Show 10 more</Text>
            </Pressable>
          )}
        </ScrollView>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: 16 },
  rowsBox: { flex: 1, minHeight: 120, justifyContent: 'center' },
  rowsStacked: { gap: GAP },
  rowsAcross: { flexDirection: 'row', gap: 12 },
  listBox: { flex: 1, marginHorizontal: -24 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backBtn: { width: 32, height: 32, justifyContent: 'center' },
  qHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  qTitle: { flex: 1 },
  row: { gap: 8 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowLabel: { flexShrink: 1, fontFamily: fonts.bodySemi, fontSize: 14 },
  rowPosters: { flexDirection: 'row', gap: 10 },
  changeBadge: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  changeBadgeSmall: { top: 3, right: 3, width: 18, height: 18, borderRadius: 9 },
  next: { textAlign: 'center' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  search: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, paddingVertical: 13, fontFamily: 'Inter_400Regular' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingHorizontal: 24, paddingBottom: 24 },
  filmTitle: { color: colors.text, fontSize: 12, marginTop: 6, fontFamily: 'Inter_400Regular' },
  topTen: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  topTenTitle: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.text },
  taste: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  tasteText: { flexShrink: 1, fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  moreBtn: { alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  moreRow: { width: '100%', minHeight: 48, flexDirection: 'row' },
  moreText: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.text },
  error: { color: colors.red }
})
