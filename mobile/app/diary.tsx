import Ionicons from '@expo/vector-icons/Ionicons'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { MonthSheet } from '../components/MonthInFilms'
import { currentPicks } from '../components/FilmPicksPicker'
import { Button, EmptyState, Poster, StatTile, Tag } from '../components/ui'
import { RefreshControl } from '../components/ui/PullToRefresh'
import { useAuth } from '../lib/auth'
import { loadDiaryWithRatings, type DiaryEntry, type DiaryRated } from '../lib/diary'
import { dayLabel, diaryRows, diaryStats, groupRowsByMonth, starsSpoken, starsText, weekdayShort, type DiaryRow } from '../lib/diaryFormat'
import { monthStory, type MonthStory } from '../lib/monthFilms'
import { colors, fonts, radii, type } from '../lib/theme'

// Your film diary: every film you watched, when, how much you liked it and what you thought. Films you rated in
// Today or Explore show on the day you rated them, ready to get stars or a note. A diary brought in from Letterboxd can
// hold thousands of films, so only the ones near the screen are drawn.
type Line = { kind: 'month'; key: string; title: string } | { kind: 'row'; key: string; row: DiaryRow }

export default function DiaryScreen() {
  const { user } = useAuth()
  const owner = user?.id
  const [entries, setEntries] = useState<DiaryEntry[]>([])
  const [rated, setRated] = useState<DiaryRated[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [refreshing, setRefreshing] = useState(false)
  // The month whose picture is open.
  const [story, setStory] = useState<MonthStory | null>(null)
  const request = useRef(0)

  const load = useCallback(async () => {
    if (!owner) return
    // Only the newest request for the current account may update the screen.
    const id = ++request.current
    try {
      const list = await loadDiaryWithRatings(owner)
      if (id !== request.current) return
      setEntries(list.entries)
      setRated(list.rated)
      setStatus('ready')
    } catch {
      if (id === request.current) setStatus((current) => (current === 'ready' ? 'ready' : 'error'))
    }
  }, [owner])

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load])
  )

  const today = new Date()
  const rows = useMemo(() => diaryRows(entries, rated), [entries, rated])
  // Rated films count as films seen, with no stars, so the average stays the one for your star ratings.
  const stats = useMemo(
    () => diaryStats([...entries, ...rows.flatMap((r) => (r.kind === 'rated' ? [{ id: '', watchedOn: r.day, stars: null, note: null, rewatch: false, loggedAt: '', film: r.rated.film }] : []))], new Date()),
    [entries, rows]
  )
  const lines = useMemo<Line[]>(
    () =>
      groupRowsByMonth(rows).flatMap((group) => [
        { kind: 'month' as const, key: group.key, title: `${group.title} · ${group.rows.length}` },
        ...group.rows.map((row) => ({ kind: 'row' as const, key: row.kind === 'entry' ? row.entry.id : `r${row.rated.film.id}`, row }))
      ]),
    [rows]
  )
  const log = () => router.push('/diary-log')

  return (
    <>
      <FlatList
        style={styles.screen}
        contentContainerStyle={styles.content}
        data={status === 'ready' ? lines : []}
        keyExtractor={(line) => line.key}
        initialNumToRender={12}
        windowSize={9}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.lime}
            onRefresh={async () => {
              setRefreshing(true)
              await load()
              setRefreshing(false)
            }}
          />
        }
        ListHeaderComponent={
          status === 'loading' ? (
            <ActivityIndicator color={colors.lime} style={{ marginTop: 40 }} accessibilityLabel="Loading your diary" />
          ) : status === 'error' ? (
            <EmptyState emoji="📡" title="Could not load your diary" body="Check your connection and try again.">
              <Button title="Try again" onPress={() => { setStatus('loading'); void load() }} />
            </EmptyState>
          ) : rows.length === 0 ? (
            <EmptyState
              emoji="📓"
              title="Start your film diary"
              body="Log every film you watch: the day, a star rating and a few words. It's private to you, and it's yours even without a single match."
            >
              <Button title="Log a film" icon="add" onPress={log} />
              <Button title="Import from Letterboxd" variant="ghost" icon="download-outline" onPress={() => router.push('/import-letterboxd')} />
            </EmptyState>
          ) : (
            <View style={styles.top}>
              <View style={styles.tiles}>
                <StatTile value={stats.thisYear} label={`In ${today.getFullYear()}`} color={colors.lime} />
                <StatTile value={stats.thisMonth} label="This month" />
                <StatTile value={stats.films} label="Films" />
                <StatTile value={stats.average == null ? '–' : `${stats.average}★`} label="Average" color={colors.gold} />
              </View>
              <Button title="Log a film" icon="add" onPress={log} />
            </View>
          )
        }
        renderItem={({ item }) =>
          item.kind === 'month' ? (
            <View style={styles.monthLine}>
              <Text style={styles.month} accessibilityRole="header">
                {item.title}
              </Text>
              <Pressable
                onPress={() => setStory(monthStory(rows, item.key, new Date(), user ? currentPicks(user).loved.map((film) => film.id) : []))}
                accessibilityRole="button"
                accessibilityLabel={`Share ${item.title.replace(/ · .*/, '')} as a picture`}
                style={({ pressed }) => [styles.share, pressed && { opacity: 0.6 }]}
              >
                <Ionicons name="share-social" size={16} color={colors.lime} />
                <Text style={styles.shareText}>Share</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.line}>
              {item.row.kind === 'entry' ? <EntryRow entry={item.row.entry} today={today} /> : <RatedRow row={item.row} today={today} />}
            </View>
          )
        }
      />
      {story && <MonthSheet key={story.key} story={story} onClose={() => setStory(null)} />}
    </>
  )
}

function DateBox({ day }: { day: string }) {
  return (
    <View style={styles.date}>
      <Text style={styles.dateDay} numberOfLines={1} maxFontSizeMultiplier={1.2}>{Number(day.slice(8, 10))}</Text>
      <Text style={styles.dateWeek} numberOfLines={1} maxFontSizeMultiplier={1.2}>{weekdayShort(day)}</Text>
    </View>
  )
}

function EntryRow({ entry, today }: { entry: DiaryEntry; today: Date }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/diary-log', params: { entryId: entry.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${entry.film.title}, watched ${dayLabel(entry.watchedOn, today)}, ${starsSpoken(entry.stars)}${entry.rewatch ? ', rewatch' : ''}. Edit`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.cardHigh }]}
    >
      <DateBox day={entry.watchedOn} />
      <Poster film={entry.film} width={44} height={62} variant="thumb" />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.title} numberOfLines={2}>
          {entry.film.title} <Text style={styles.year}>{entry.film.year}</Text>
        </Text>
        <View style={styles.meta}>
          {entry.stars ? <Text style={styles.stars}>{starsText(entry.stars)}</Text> : null}
          {entry.rewatch ? <Tag label="Rewatch" tone="cyan" icon="repeat" /> : null}
        </View>
        {entry.note ? <Text style={styles.note} numberOfLines={3}>{entry.note}</Text> : null}
      </View>
    </Pressable>
  )
}

const RATED = {
  love: { label: 'Liked it', tone: 'pink', icon: 'heart' },
  meh: { label: 'So-so', tone: 'orange', icon: 'remove' },
  hate: { label: 'Didn’t like', tone: 'red', icon: 'close' }
} as const

// A film you rated in Today or Explore: tapping it logs it with stars or a note, which then takes its place.
function RatedRow({ row, today }: { row: Extract<DiaryRow, { kind: 'rated' }>; today: Date }) {
  const { film, rating } = row.rated
  const look = RATED[rating] ?? RATED.love
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/diary-log', params: { filmId: String(film.id), title: film.title, ...(film.year ? { year: String(film.year) } : {}) } })
      }
      accessibilityRole="button"
      accessibilityLabel={`${film.title}, rated ${look.label} ${dayLabel(row.day, today)}. Add stars or a note`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.cardHigh }]}
    >
      <DateBox day={row.day} />
      <Poster film={film} width={44} height={62} variant="thumb" />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.title} numberOfLines={2}>
          {film.title} <Text style={styles.year}>{film.year}</Text>
        </Text>
        <View style={styles.meta}>
          <Tag label={look.label} tone={look.tone} icon={look.icon} />
        </View>
        <Text style={styles.add}>Add stars or a note</Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 48 },
  top: { gap: 12 },
  tiles: { flexDirection: 'row', gap: 8 },
  monthLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 14 },
  month: { ...type.label, flexShrink: 1 },
  share: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 6 },
  shareText: { fontFamily: fonts.semi, fontSize: 14, color: colors.lime },
  line: { marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 12 },
  date: { width: 34, alignItems: 'center', paddingTop: 2 },
  dateDay: { fontFamily: fonts.display, fontSize: 22, color: colors.text, letterSpacing: -0.5 },
  dateWeek: { fontFamily: fonts.semi, fontSize: 11, color: colors.muted, textTransform: 'uppercase' },
  title: { fontFamily: fonts.bold, color: colors.text, fontSize: 16, lineHeight: 20 },
  year: { fontFamily: fonts.medium, color: colors.faint, fontSize: 14 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  stars: { color: colors.gold, fontSize: 15, letterSpacing: 1 },
  note: { ...type.small, color: colors.soft },
  add: { fontFamily: fonts.semi, color: colors.lime, fontSize: 13 }
})
