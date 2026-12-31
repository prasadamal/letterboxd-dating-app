import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, Chip, EmptyState, Poster, Tag, type Tone } from '../components/ui'
import { apiFetch } from '../lib/api'
import { useAuth } from '../lib/auth'
import { haptic } from '../lib/haptics'
import {
  ANSWERS,
  FILTERS,
  answerLabel,
  filterCounts,
  isNew,
  matchesFilter,
  starsText,
  withAnswer,
  withWatchlist,
  type Answer,
  type FilmFilter,
  type ImportedFilm
} from '../lib/importedFilms'
import { lastImportNow, loadLastImport, updateLastImport } from '../lib/lastImport'
import { isSaved, refreshWatchlist, toggleWatchlist, useWatchlist } from '../lib/watchlist'
import { colors, fonts, radii, type } from '../lib/theme'

const ROW_HEIGHT = 84
const ANSWER_TONE: Record<Answer, Tone> = { love: 'pink', hate: 'red', meh: 'orange', skip: 'cyan' }

// Every film the last Letterboxd import found in TwoTickets, with its answer here and its Letterboxd stars.
// Long press (or tap) a film for options: change the answer, the watchlist, or log a viewing.
export default function ImportedFilmsScreen() {
  const { user } = useAuth()
  const owner = user?.id ?? null
  const [films, setFilms] = useState<ImportedFilm[] | null>(() => lastImportNow(owner)?.films ?? null)
  const [savedAt, setSavedAt] = useState<string | null>(() => lastImportNow(owner)?.savedAt ?? null)
  const [loading, setLoading] = useState(films === null)
  const [filter, setFilter] = useState<FilmFilter>('all')
  const [open, setOpen] = useState<ImportedFilm | null>(null)

  useEffect(() => {
    let live = true
    loadLastImport(owner).then((saved) => {
      if (!live) return
      setFilms(saved?.films ?? null)
      setSavedAt(saved?.savedAt ?? null)
      setLoading(false)
    })
    // The bookmark on each row follows the member's real watchlist.
    refreshWatchlist().catch(() => null)
    return () => {
      live = false
    }
  }, [owner])

  const counts = useMemo(() => filterCounts(films ?? []), [films])
  const shown = useMemo(() => (films ?? []).filter((f) => matchesFilter(f, filter)), [films, filter])

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={colors.lime} />
      </View>
    )
  }

  if (!films || !owner) {
    return (
      <View style={styles.screen}>
        <EmptyState emoji="📥" title="No import yet" body="Import your Letterboxd export and every film it brings will be listed here.">
          <Button title="Import from Letterboxd" icon="download-outline" onPress={() => router.replace('/import-letterboxd')} />
        </EmptyState>
      </View>
    )
  }

  // Changes from the overlay land here, only for the account that made them.
  const change = (next: (list: ImportedFilm[]) => ImportedFilm[], forOwner: string) => {
    if (forOwner !== owner) return
    setFilms((list) => {
      if (!list) return list
      const updated = next(list)
      updateLastImport(forOwner, updated)
      return updated
    })
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={shown}
        keyExtractor={(f) => String(f.id)}
        initialNumToRender={12}
        windowSize={9}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={type.h2}>Your imported films</Text>
            <Text style={type.small}>
              {films.length === 1 ? '1 film' : `${films.length} films`} from your Letterboxd{savedAt ? ` · imported ${new Date(savedAt).toLocaleDateString()}` : ''}. Long press a film for options.
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.filters} accessibilityRole="tablist">
                {FILTERS.filter((f) => f.key === 'all' || f.key === filter || counts[f.key] > 0).map((f) => (
                  <Chip key={f.key} label={`${f.label} ${counts[f.key]}`} selected={filter === f.key} onPress={() => setFilter(f.key)} accessibilityRole="tab" />
                ))}
              </View>
            </ScrollView>
          </View>
        }
        ListEmptyComponent={<Text style={[type.small, styles.none]}>No films here.</Text>}
        renderItem={({ item }) => <FilmLine film={item} onOpen={() => setOpen(item)} />}
      />
      <FilmOptions
        film={open ? (films.find((f) => f.id === open.id) ?? open) : null}
        owner={owner}
        onClose={() => setOpen(null)}
        onChange={change}
      />
    </View>
  )
}

function FilmLine({ film, onOpen }: { film: ImportedFilm; onOpen: () => void }) {
  const stars = starsText(film.stars)
  return (
    <Pressable
      onLongPress={() => {
        haptic.select()
        onOpen()
      }}
      onPress={onOpen}
      delayLongPress={300}
      accessibilityRole="button"
      accessibilityLabel={`${film.title}${film.year ? `, ${film.year}` : ''}. ${answerLabel(film.answer)}${stars ? `. ${film.stars! / 2} ${film.stars === 2 ? 'star' : 'stars'} on Letterboxd` : ''}`}
      accessibilityHint="Opens options for this film"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Poster film={film} width={46} variant="thumb" />
      <View style={styles.rowText}>
        <Text style={styles.title} numberOfLines={1}>
          {film.title}
          {film.year ? <Text style={styles.year}> {film.year}</Text> : null}
        </Text>
        <Text style={styles.stars} numberOfLines={1}>
          {stars || 'No stars'}
          {film.liked ? <Text style={styles.heart}> ♥</Text> : null}
          <Text style={styles.on}> on Letterboxd</Text>
        </Text>
        {isNew(film) ? <Text style={styles.newLine}>New here</Text> : null}
      </View>
      <View style={styles.tag}>{film.answer ? <Tag label={answerLabel(film.answer)} tone={ANSWER_TONE[film.answer]} /> : <Tag label="Not rated" />}</View>
    </Pressable>
  )
}

function FilmOptions({
  film,
  owner,
  onClose,
  onChange
}: {
  film: ImportedFilm | null
  owner: string
  onClose: () => void
  onChange: (next: (list: ImportedFilm[]) => ImportedFilm[], forOwner: string) => void
}) {
  const watch = useWatchlist()
  const insets = useSafeAreaInsets()
  // What is being saved, and the last error, per film: closing the overlay and opening another film while a
  // save is still on its way never shows the first film's spinner or error on the second.
  const [busyFor, setBusyFor] = useState<Record<number, string>>({})
  const [failure, setFailure] = useState<{ id: number; message: string } | null>(null)
  // React state updates a frame late; this stops a double tap from sending the same change twice.
  const sending = useRef(new Set<number>())

  if (!film) return null
  const saved = watch.owner === owner ? watch.ids.has(film.id) : film.onWatchlist
  const busy = busyFor[film.id] ?? null
  const error = failure?.id === film.id ? failure.message : ''

  const run = async (what: string, job: () => Promise<void>) => {
    const id = film.id
    if (sending.current.has(id)) return
    sending.current.add(id)
    setBusyFor((b) => ({ ...b, [id]: what }))
    setFailure(null)
    try {
      await job()
    } catch (err) {
      setFailure({ id, message: err instanceof Error ? err.message : 'Could not save. Check your connection and try again.' })
    } finally {
      sending.current.delete(id)
      setBusyFor((b) => {
        const next = { ...b }
        delete next[id]
        return next
      })
    }
  }

  const answer = (next: Answer) =>
    run(next, async () => {
      if (film.answer === next) return
      await apiFetch(`/movies/${film.id}/rate`, { method: 'POST', body: JSON.stringify({ reaction: next }) })
      haptic.success()
      onChange((list) => withAnswer(list, film.id, next), owner)
      // Any answer but "haven't seen it" means seen: the server took it off the watchlist.
      if (next !== 'skip') refreshWatchlist().catch(() => null)
    })

  const flipWatchlist = () =>
    run('watchlist', async () => {
      await toggleWatchlist(film.id)
      onChange((list) => withWatchlist(list, film.id, isSaved(film.id)), owner)
    })

  const logViewing = () => {
    onClose()
    router.push({ pathname: '/diary-log', params: { filmId: String(film.id), title: film.title, year: film.year ? String(film.year) : '' } })
  }

  const stars = starsText(film.stars)
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close options" />
      <View style={[styles.sheet, { bottom: 12 + Math.max(12, insets.bottom) }]} accessibilityViewIsModal>
        <View style={styles.sheetHead}>
          <Poster film={film} width={64} variant="thumb" />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.sheetTitle} numberOfLines={2}>
              {film.title}
              {film.year ? <Text style={styles.year}> {film.year}</Text> : null}
            </Text>
            <Text style={styles.stars}>
              {stars || 'No stars'}
              {film.liked ? <Text style={styles.heart}> ♥</Text> : null}
              <Text style={styles.on}> on Letterboxd</Text>
            </Text>
            {film.watchedOn ? <Text style={type.small}>Last watched {film.watchedOn}</Text> : null}
          </View>
        </View>

        <Text style={styles.label}>Your answer in TwoTickets</Text>
        <View style={styles.answers}>
          {ANSWERS.map((a) => {
            const on = film.answer === a.key
            return (
              <Pressable
                key={a.key}
                onPress={() => answer(a.key)}
                disabled={busy !== null}
                accessibilityRole="radio"
                aria-checked={on}
                style={({ pressed }) => [styles.answer, on && styles.answerOn, pressed && styles.pressed]}
              >
                {busy === a.key ? (
                  <ActivityIndicator size="small" color={on ? colors.onLime : colors.text} />
                ) : (
                  <Text style={[styles.answerText, on && styles.answerTextOn]}>{a.label}</Text>
                )}
              </Pressable>
            )
          })}
        </View>
        <Text style={type.small}>Changing it here changes your matches, like answering in Explore.</Text>

        <View style={styles.actions}>
          <Action
            icon={saved ? 'bookmark' : 'bookmark-outline'}
            label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
            onPress={flipWatchlist}
            busy={busy === 'watchlist'}
            disabled={busy !== null}
          />
          <Action icon="book-outline" label="Log a viewing in your diary" onPress={logViewing} disabled={busy !== null} />
        </View>

        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button title="Close" variant="ghost" onPress={onClose} />
      </View>
    </Modal>
  )
}

function Action({ icon, label, onPress, busy, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.action, pressed && styles.pressed, disabled && !busy && styles.dim]}
    >
      <Ionicons name={icon} size={20} color={colors.text} />
      <Text style={styles.actionText}>{label}</Text>
      {busy ? <ActivityIndicator size="small" color={colors.text} /> : <Ionicons name="chevron-forward" size={18} color={colors.faint} />}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: 48 },
  header: { padding: 20, paddingBottom: 8, gap: 8 },
  filters: { flexDirection: 'row', gap: 8, paddingVertical: 6 },
  none: { paddingHorizontal: 20 },
  row: { height: ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  pressed: { opacity: 0.7 },
  dim: { opacity: 0.5 },
  rowText: { flex: 1, gap: 2 },
  tag: { justifyContent: 'center' },
  title: { fontFamily: fonts.bold, color: colors.text, fontSize: 15 },
  year: { fontFamily: fonts.body, color: colors.faint, fontSize: 13 },
  stars: { color: colors.gold, fontSize: 13 },
  heart: { color: colors.pink },
  on: { color: colors.faint, fontSize: 12 },
  newLine: { color: colors.green, fontSize: 12 },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    position: 'absolute',
    left: 12,
    right: 12,
    backgroundColor: colors.bgElevated,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 18,
    gap: 12
  },
  sheetHead: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  sheetTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 18 },
  label: { fontFamily: fonts.bold, color: colors.soft, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6 },
  answers: { flexDirection: 'row', gap: 8 },
  answer: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6
  },
  answerOn: { backgroundColor: colors.lime, borderColor: colors.lime },
  answerText: { color: colors.text, fontFamily: fonts.semi, fontSize: 13, textAlign: 'center' },
  answerTextOn: { color: colors.onLime },
  actions: { gap: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 4 },
  actionText: { flex: 1, color: colors.text, fontSize: 15 },
  error: { color: colors.red, fontSize: 14 }
})
