import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, AppState, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { DailyResultsCard } from '../../components/DailyResultsCard'
import { LevelLine } from '../../components/FilmLevel'
import { LevelUpTicket } from '../../components/LevelUpTicket'
import { NextStampLine } from '../../components/Stamps'
import { FilmSwipeDeck } from '../../components/FilmSwipeDeck'
import { FriendRequestsCard } from '../../components/FriendRequestsCard'
import { PeopleComingSoon } from '../../components/PeopleComingSoon'
import { InstallAppCard } from '../../components/InstallAppCard'
import { NewVersionLine } from '../../components/NewVersionLine'
import { NotificationsCard } from '../../components/NotificationsCard'
import { Avatar, Button, Card, MatchPill, SectionTitle, TAB_BAR_SPACE } from '../../components/ui'
import { RefreshControl } from '../../components/ui/PullToRefresh'
import { apiFetch } from '../../lib/api'
import { reachedToday } from '../../lib/filmLevel'
import { countsFor, stampLineAfter, type NextStamp, type StampLine } from '../../lib/filmStamps'
import { clearGuestAnswers, dropGuestAnswer, guestAnsweredIds, sendGuestAnswers } from '../../lib/guestAnswers'
import { restoreFailed, undoPlan, type Answer } from '../../lib/deckQueue'
import { useAuth } from '../../lib/auth'
import { haptic } from '../../lib/haptics'
import { useNewVersion } from '../../lib/newVersion'
import { roomForLine } from '../../lib/newVersionRules'
import { usePlatform } from '../../lib/platform'
import { WEB_URL } from '../../lib/profileOptions'
import { isSaved, refreshWatchlist } from '../../lib/watchlist'
import { freezeNote, streakExplainer } from '../../lib/streakFreeze'
import { colors, fonts, radii, type } from '../../lib/theme'
import { SMALL_PHONE, useScreenSize } from '../../lib/screenSize'
import { SLOW_HINT, useSlowHint } from '../../lib/useSlowHint'
import { createNewDayCheck, createSaveTracker, shortDay, utcDayKey } from '../../lib/todayRollover'
import { scoreKnown } from '../../lib/matchScore'
import type { DailyResults, Friend, FriendRequest, FriendsAnswer, Movie, Reaction, Streak } from '../../lib/types'

const DEFAULT_DAILY_COUNT = 10
const UNDO_MS = 12_000
/** How much longer the films may take because of the stamp line above them. */
const STAMP_WAIT_MS = 300

export default function TodayScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, refreshUser } = useAuth()
  const { platform, refreshPlatform } = usePlatform()
  // On a small phone, or with large text, the diary button is its icon alone: with the word, "Today" broke in two.
  const { width, height, fontScale } = useScreenSize()
  const roomForDiaryWord = width / fontScale >= 380
  const [movies, setMovies] = useState<Movie[] | null>(null)
  const [number, setNumber] = useState<number | null>(null)
  const [results, setResults] = useState<DailyResults | null>(null)
  const [friends, setFriends] = useState<Friend[]>([])
  const [requests, setRequests] = useState<FriendRequest[]>([])
  const [myCode, setMyCode] = useState('')
  const [streak, setStreak] = useState<Streak | null>(null)
  const [later, setLater] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  // The film answered last, while it can still be taken back (a mis-swipe), with what Undo needs to
  // restore on the server: the answer it replaced (null: none) and whether it was on the watchlist.
  const [lastRated, setLastRated] = useState<{ movie: Movie; answer: Reaction; previous?: Answer | null; wasSaved: boolean } | null>(null)
  // Stops a double tap from undoing twice (React state alone doesn't lock same-tick taps).
  const undoing = useRef(false)
  const loadedDay = useRef('')
  const newDayCheck = useRef(createNewDayCheck(loadedDay)).current
  // Ratings still saving: every reload waits for them, so a just-rated film never comes back.
  const saves = useRef(createSaveTracker()).current
  // refreshUser is a new function after every change of the member; Today isn't to load again for that.
  const latestRefreshUser = useRef(refreshUser)
  latestRefreshUser.current = refreshUser
  // Answers given before signing in are on their way to the account (the finished day says so).
  const [savingEarlier, setSavingEarlier] = useState(false)
  // Only the newest load may change the screen (Retry, pull to refresh and the new day can overlap).
  const loadSeq = useRef(0)
  const shownNumber = useRef<number | null>(null)
  // Shown for a moment after the films changed at 00:00 UTC while Today was open.
  const [newDay, setNewDay] = useState<{ label: string; savedFirst: boolean } | null>(null)

  // The film stamp a film or two away, for the line above the films. It comes with the films or not at all: a line that
  // came later pushed the poster together under someone's finger. Only the newest answer counts.
  const [stampLine, setStampLine] = useState<StampLine | null>(null)
  const stampSeq = useRef(0)
  const updateStampLine = useCallback(() => {
    const seq = ++stampSeq.current
    apiFetch<NextStamp>('/users/next-stamp')
      .then((now) => seq === stampSeq.current && setStampLine((line) => line && stampLineAfter(line, now)))
      .catch(() => null)
  }, [])

  const loadResults = useCallback(async () => {
    const data = await apiFetch<{ results: DailyResults }>('/movies/daily/results')
    setResults(data.results)
    setStreak(data.results.streak)
  }, [])

  /**
   * Saves the answers given before signing in. A film that couldn't be saved comes back into the deck; its answer stays
   * on the phone for the next load.
   */
  const saveEarlier = useCallback(
    async (films: Movie[]) => {
      setSavingEarlier(true)
      try {
        const sent = await sendGuestAnswers(films.map((m) => m.id), (id, reaction) =>
          apiFetch(`/movies/${id}/rate`, { method: 'POST', body: JSON.stringify({ reaction }) })
        )
        const missed = films.filter((m) => !sent.includes(m.id))
        if (missed.length) setMovies((list) => [...(list || []).filter((m) => !missed.some((x) => x.id === m.id)), ...missed])
        await loadResults().catch(() => null)
      } finally {
        setSavingEarlier(false)
      }
      latestRefreshUser.current().catch(() => null)
    },
    [loadResults]
  )

  /** Loads today's films; true when this load's answer is the one on screen. */
  const load = useCallback(async (): Promise<boolean> => {
    const seq = ++loadSeq.current
    setError('')
    try {
      // A rating sent just before this load must land first, or the server would hand that film back.
      await saves.settled()
      if (seq !== loadSeq.current) return false
      const todaysFilms = apiFetch<{ movies: Movie[]; number: number }>('/movies/daily')
      // The films don't wait for the stamp: it has until they are here, and a moment more.
      const stamp = Promise.race([
        apiFetch<NextStamp>('/users/next-stamp').then((now) => now.stamp).catch(() => null),
        todaysFilms.then(() => new Promise<null>((done) => setTimeout(() => done(null), STAMP_WAIT_MS))).catch(() => null)
      ])
      const [daily, people, closest] = await Promise.all([
        todaysFilms,
        apiFetch<FriendsAnswer>('/friends').catch((): FriendsAnswer => ({ friends: [], myCode: '' })),
        stamp
      ])
      if (seq !== loadSeq.current) return false
      stampSeq.current += 1 // an older question about the stamp doesn't change this line
      setStampLine(closest ? { stamp: closest, earned: null } : null)
      // Films answered before signing in ("Swipe today's films" on the welcome screen) aren't asked again: they leave
      // the deck at once and are saved behind it (saveEarlier).
      const earlier = await guestAnsweredIds(daily.movies.map((m) => m.id))
      if (seq !== loadSeq.current) return false
      const films = earlier.length ? daily.movies.filter((m) => !earlier.includes(m.id)) : daily.movies
      // Undo belongs to the deck it was made on: a new day's films can't take yesterday's answer back.
      if (shownNumber.current !== null && daily.number !== shownNumber.current) setLastRated(null)
      shownNumber.current = daily.number
      setMovies(films)
      setNumber(daily.number)
      setFriends(people.friends)
      setRequests(people.requests || [])
      setMyCode(people.myCode)
      loadedDay.current = utcDayKey()
      if (earlier.length) saves.track(saveEarlier(daily.movies.filter((m) => earlier.includes(m.id)))).catch(() => null)
      else void clearGuestAnswers() // yesterday's, or films this account has answered already
      // Rated films are no longer in `movies`; the results carry the full count and everyone's verdicts.
      await loadResults().catch(() => null)
      return true
    } catch (err) {
      if (seq !== loadSeq.current) return false
      setError(err instanceof Error ? err.message : "Could not load today's films")
      return false
    }
  }, [loadResults, saveEarlier, saves])

  /** Loads the new day's films if 00:00 UTC (5:30 a.m. in India) has passed since the last load. */
  const pickUpNewDay = useCallback(async () => {
    const savedFirst = saves.pending() > 0
    if (!(await newDayCheck(load, () => shownNumber.current))) return
    setLater(false)
    setNewDay({ label: shortDay(), savedFirst })
  }, [load, newDayCheck, saves])

  useEffect(() => {
    if (!newDay) return
    const timer = setTimeout(() => setNewDay(null), 8_000)
    return () => clearTimeout(timer)
  }, [newDay])

  // Reload when the tab comes back into focus on a new UTC day (new films) or for the first time.
  // Otherwise just refresh the film friends, so someone added on the friends screen shows up here.
  // While Today stays open, a check every half minute notices 00:00 UTC and picks up the new ten.
  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        pickUpNewDay().catch(() => null)
      }, 30_000)
      if (!loadedDay.current) load()
      else if (loadedDay.current !== utcDayKey()) pickUpNewDay().catch(() => null)
      else
        apiFetch<FriendsAnswer>('/friends')
          .then((people) => {
            setFriends(people.friends)
            setRequests(people.requests || [])
            setMyCode(people.myCode)
          })
          .catch(() => null)
      return () => clearInterval(timer)
    }, [load, pickUpNewDay])
  )

  // Coming back from the background isn't a tab focus: if the films changed overnight (00:00 UTC)
  // while the app sat open on Today, load the new day instead of showing yesterday's deck.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') pickUpNewDay().catch(() => null)
    })
    return () => sub.remove()
  }, [pickUpNewDay])

  const remaining = movies?.length ?? 0
  const deckTotal = Math.max(results?.total ?? 0, remaining, DEFAULT_DAILY_COUNT)

  /** A restart into a new version waits for a rating that is still being saved. */
  function ratingsSaved() {
    return saves.settled()
  }

  // Tracked, so a reload waits for the save (see `saves`).
  function rate(movie: Movie, reaction: Reaction) {
    return saves.track(saveRating(movie, reaction))
  }

  async function saveRating(movie: Movie, reaction: Reaction) {
    const wasSaved = isSaved(movie.id)
    const data = await apiFetch<{ streak?: Streak | null; previous?: Answer | null }>(`/movies/${movie.id}/rate`, {
      method: 'POST',
      body: JSON.stringify({ reaction })
    })
    // An answer from before signing in that couldn't be saved: this one takes its place.
    dropGuestAnswer(movie.id).catch(() => undefined)
    if (data.streak) setStreak(data.streak)
    setMovies((list) => (list || []).filter((m) => m.id !== movie.id))
    setLastRated({ movie, answer: reaction, previous: data.previous, wasSaved })
    // Any answer but "not seen" means seen: the server took it off the watchlist, so the bookmark follows.
    if (reaction !== 'skip' && wasSaved) refreshWatchlist().catch(() => null)
    // A film that moves the stamp on the line above: read it again, so the count is right.
    if (reaction !== 'skip' && stampLine && (stampLine.earned || countsFor(stampLine.stamp, movie))) updateStampLine()
  }

  // Undo stays offered for a few seconds after each answer.
  useEffect(() => {
    if (!lastRated) return
    const timer = setTimeout(() => setLastRated(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [lastRated])

  /**
   * Takes the last answer back on the server (removes it, or restores the one it replaced, and puts the film
   * back on the watchlist if the answer took it off), then returns the film to the top of the deck. If the
   * server refuses, nothing changes here and the member is told, so the deck never shows a film whose
   * answer is still saved as if it weren't.
   */
  async function undoLast() {
    const last = lastRated
    if (!last || undoing.current) return
    undoing.current = true
    haptic.tap()
    try {
      const plan = undoPlan(last.movie.id, last.answer, last.previous, last.wasSaved)
      if (plan.request) {
        await apiFetch(plan.request.path, { method: plan.request.method, ...(plan.request.body ? { body: JSON.stringify(plan.request.body) } : {}) })
      }
      if (plan.restoreWatchlist) {
        await apiFetch(`/movies/${last.movie.id}/watchlist`, { method: 'PUT' }).catch(() => null)
        refreshWatchlist().catch(() => null)
      }
      setLastRated((current) => (current?.movie.id === last.movie.id ? null : current))
      setLater(false)
      setMovies((list) => restoreFailed(list || [], last.movie))
      loadResults().catch(() => null)
      if (last.answer !== 'skip' && stampLine) updateStampLine()
    } catch (err) {
      Alert.alert('Could not undo', err instanceof Error ? err.message : 'Try again')
    } finally {
      undoing.current = false
    }
  }

  // Finishing the day: celebrate, then load everyone's verdicts and the updated profile (streak, personality).
  const previousRemaining = useRef<number | null>(null)
  useEffect(() => {
    const before = previousRemaining.current
    previousRemaining.current = movies === null ? null : remaining
    if (before && remaining === 0) {
      haptic.success()
      loadResults().catch(() => null)
      refreshUser().catch(() => null)
    }
  }, [movies, remaining, loadResults, refreshUser])

  const playing = remaining > 0 && !later
  const currentStreak = streak?.current ?? user?.streak?.current ?? 0
  const datingOn = user?.dating_enabled !== false
  const country = platform?.country

  const shownStreak = streak ?? user?.streak ?? null
  const streakPill = (
    <Pressable
      onPress={() => {
        const { title, message } = streakExplainer(shownStreak)
        Alert.alert(title, message)
      }}
      style={[styles.streakPill, !currentStreak && { opacity: 0.6 }]}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${currentStreak} day streak. How streaks work`}
    >
      <Text style={styles.streakText}>
        🔥 {currentStreak}
        {shownStreak?.freeze?.ready ? ' 🧊' : ''}
      </Text>
    </Pressable>
  )
  const freezeLine = freezeNote(shownStreak)
  // The very first day, until the first answer: people came here from picking four films, and four more looked like the
  // same question again.
  const firstDay = !results?.played && !(shownStreak?.best ?? 0)

  // Film diary from the top of Today: open it, or log a film straight away.
  const diaryShortcut = (
    <View style={styles.diaryRow}>
      <Pressable onPress={() => router.push('/diary')} style={styles.diaryPill} hitSlop={6} accessibilityRole="button" accessibilityLabel="Open your film diary">
        <Ionicons name="book-outline" size={16} color={colors.text} />
        {roomForDiaryWord ? <Text style={styles.diaryText}>Diary</Text> : null}
      </Pressable>
      <Pressable onPress={() => router.push('/diary-log')} style={styles.logBtn} hitSlop={6} accessibilityRole="button" accessibilityLabel="Log a film you watched">
        <Ionicons name="add" size={22} color={colors.onLime} />
      </Pressable>
    </View>
  )

  const newVersion = useNewVersion()
  const newVersionLine = newVersion ? <NewVersionLine before={ratingsSaved} /> : null

  // On a poor connection this can take a while: say so after 5 s.
  const slowFirstLoad = useSlowHint(movies === null && !error)
  if (movies === null) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        {error ? (
          <View style={styles.loadBox} accessibilityLiveRegion="polite">
            <Text style={[type.h3, styles.centerText]}>Couldn’t load today’s films</Text>
            <Text style={[type.small, styles.centerText]}>Check your connection and try again. Ratings you already made are safe.</Text>
            <Button title="Retry" icon="refresh" onPress={load} />
            {/* The new version may be the one that puts this right. */}
            {newVersionLine}
          </View>
        ) : (
          <View style={styles.loadBox} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.lime} size="large" accessibilityLabel="Loading" />
            <Text style={[type.h3, styles.centerText]}>Getting today’s ten films</Text>
            <Text style={[type.small, styles.centerText]}>
              {slowFirstLoad ? SLOW_HINT : 'This usually takes a few seconds.'}
            </Text>
            {/* Starts the request again; the slower one is ignored if it answers later. */}
            {slowFirstLoad && <Button title="Retry" variant="secondary" icon="refresh" onPress={load} />}
          </View>
        )}
      </View>
    )
  }

  const newDayNote = newDay ? (
    <Pressable onPress={() => setNewDay(null)} style={styles.newDay} accessibilityRole="button" accessibilityLabel="Dismiss" accessibilityLiveRegion="polite">
      <Text style={styles.newDayTitle}>New ten for {newDay.label}</Text>
      {newDay.savedFirst ? <Text style={type.small}>Your last rating from yesterday saved first.</Text> : null}
    </Pressable>
  ) : null

  // A refresh that failed after the films were already on screen: keep them, and offer to try again.
  const refreshError = error ? (
    <Card style={styles.refreshError}>
      <Text style={type.h3}>Couldn’t refresh today’s films</Text>
      <Text style={type.small}>Check your connection and try again. Ratings you already made are safe.</Text>
      <Button title="Retry" variant="secondary" icon="refresh" size="md" onPress={load} />
    </Card>
  ) : null

  if (playing) {
    const lineFits = roomForLine(height - insets.top - insets.bottom, fontScale)
    // The tab bar stands above Android's own bar at the bottom, so "Finish later" needs that room too.
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: TAB_BAR_SPACE - 8 + Math.max(insets.bottom - 10, 0) }]}>
        <View style={[styles.playHeader, { paddingHorizontal: 20 }]}>
          {newVersion && !lineFits ? (
            <NewVersionLine asHeading before={ratingsSaved} style={{ flex: 1 }} />
          ) : (
            <View style={{ flex: 1 }}>
              {/* Kept to one line: next to the diary, + and streak buttons, the longer label wrapped onto three. */}
              <Text style={type.label} numberOfLines={1} accessibilityLabel={`Daily number ${number}, the same films for everyone`}>
                Daily #{number}
              </Text>
              <Text style={[type.h1, width < SMALL_PHONE && styles.todaySmall]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>Today</Text>
            </View>
          )}
          {diaryShortcut}
          {streakPill}
        </View>
        {freezeLine ? <Text style={[styles.freezeLine, { marginHorizontal: 20 }]}>{freezeLine}</Text> : null}
        {newVersionLine && lineFits ? <View style={{ marginHorizontal: 20, marginBottom: 6 }}>{newVersionLine}</View> : null}
        {newDayNote ? <View style={{ marginHorizontal: 20, marginBottom: 6 }}>{newDayNote}</View> : null}
        {/* The closest film stamp, only where a line fits and nothing else already takes that room. */}
        {stampLine && lineFits && !newVersionLine && !newDayNote && !freezeLine ? (
          <View style={{ marginHorizontal: 20, marginBottom: 6 }}>
            <NextStampLine line={stampLine} onPress={() => router.push('/stamps')} />
          </View>
        ) : null}
        {/* The new day's films didn't load: yesterday's stay on screen, so say so. The app tries again by itself too. */}
        {error ? (
          <Pressable onPress={load} style={styles.deckError} accessibilityRole="button" accessibilityLiveRegion="polite" accessibilityLabel="Couldn’t refresh today’s films. Try again">
            <Text style={[type.small, { flex: 1 }]} numberOfLines={2}>Couldn’t refresh today’s films.</Text>
            <Text style={styles.deckErrorRetry}>Retry</Text>
          </Pressable>
        ) : null}
        <FilmSwipeDeck movies={movies} total={Math.max(deckTotal, 1)} firstDay={firstDay} onRate={rate} undoTitle={lastRated?.movie.title ?? null} onUndo={undoLast} />
        <Pressable onPress={() => setLater(true)} style={styles.laterBtn} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.laterText}>{remaining < deckTotal ? `Finish later · ${remaining} left today` : 'Finish later'}</Text>
        </Pressable>
      </View>
    )
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: TAB_BAR_SPACE }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.lime}
          onRefresh={async () => {
            setRefreshing(true)
            await Promise.all([load(), refreshPlatform().catch(() => null)])
            setRefreshing(false)
          }}
        />
      }
    >
      <View style={styles.playHeader}>
        <View style={{ flex: 1 }}>
          <Text style={type.label}>Daily #{number}</Text>
          <Text style={[type.h1, width < SMALL_PHONE && styles.todaySmall]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>Today</Text>
        </View>
        {diaryShortcut}
        {streakPill}
      </View>

      {freezeLine ? <Text style={styles.freezeLine}>{freezeLine}</Text> : null}
      {newVersionLine}
      {newDayNote}
      {refreshError}

      {lastRated && remaining === 0 && (
        <Pressable onPress={undoLast} style={styles.undoRow} accessibilityRole="button" accessibilityLabel={`Undo your answer for ${lastRated.movie.title}`}>
          <Ionicons name="arrow-undo" size={16} color={colors.text} />
          <Text style={styles.undoText} numberOfLines={1}>
            Mis-swiped {lastRated.movie.title}? Undo
          </Text>
        </Pressable>
      )}

      {remaining > 0 && (
        <Card style={styles.leftCard}>
          <Text style={type.h3}>{remaining} of today’s {deckTotal} films left</Text>
          <Text style={type.small}>Finish them to keep your streak and see how everyone voted.</Text>
          <Button title="Keep swiping" icon="play" size="md" onPress={() => setLater(false)} />
        </Card>
      )}

      {savingEarlier && remaining === 0 ? (
        <Card style={styles.leftCard}>
          <ActivityIndicator color={colors.lime} />
          <Text style={[type.small, { textAlign: 'center' }]} accessibilityLiveRegion="polite">Saving your answers…</Text>
        </Card>
      ) : null}
      {results && results.played > 0 && !(savingEarlier && remaining === 0) && <DailyResultsCard results={results} />}
      {results?.level && remaining === 0 && !savingEarlier ? <LevelLine level={results.level} isNew={reachedToday(results.level, results.films)} /> : null}
      {results?.level && remaining === 0 && !savingEarlier ? (
        <LevelUpTicket level={results.level} isNew={reachedToday(results.level, results.films)} onSeeProfile={() => router.push('/(tabs)/profile')} />
      ) : null}

      {/* Web version in a browser tab: how to put it on the Home Screen (nothing on phones). */}
      <InstallAppCard place="today" />
      <NotificationsCard place="today" />

      <SectionTitle title="Your film people" action={friends.length ? 'See all' : undefined} onAction={() => router.push('/friends')} />
      <FriendRequestsCard requests={requests} />
      {friends.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.peopleRow}>
          {friends.slice(0, 8).map((friend) => (
            <Pressable
              key={friend.id}
              style={styles.person}
              onPress={() => router.push({ pathname: '/compare/[userId]', params: { userId: friend.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${friend.name}, ${scoreKnown(friend) ? `${friend.score}% match` : 'no match score yet'}`}
            >
              <View>
                <Avatar uri={friend.photo_url} name={friend.name} size={64} ring />
                {/* Their film personality as a sticker on the avatar. */}
                {friend.personality && (
                  <View style={styles.sticker} accessibilityLabel={friend.personality.name}>
                    <Text style={styles.stickerText}>{friend.personality.emoji}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.personName} numberOfLines={1}>{friend.name}</Text>
              <MatchPill score={scoreKnown(friend) ? friend.score : null} size="sm" />
            </Pressable>
          ))}
          <Pressable style={[styles.person, styles.addPerson]} onPress={() => router.push('/friends')} accessibilityRole="button" accessibilityLabel="Add a friend">
            <View style={styles.addCircle}>
              <Ionicons name="add" size={28} color={colors.lime} />
            </View>
            <Text style={styles.personName}>Add</Text>
          </Pressable>
        </ScrollView>
      ) : (
        <Card>
          <Text style={type.h3}>Who has your taste?</Text>
          <Text style={type.small}>Add friends with their code and see your taste match, shared favourites and films to watch together.</Text>
          <View style={styles.inviteRow}>
            <Button
              title="Invite friends"
              icon="share-social"
              size="md"
              style={{ flex: 1 }}
              disabled={!myCode}
              onPress={() =>
                Share.share({
                  message: `Swipe today's films with me on TwoTickets and see how our taste matches 🎬 My code: ${myCode} ${WEB_URL}`
                }).catch(() => null)
              }
            />
            <Button title="Add by code" variant="secondary" size="md" onPress={() => router.push('/friends')} />
          </View>
        </Card>
      )}

      {platform?.datingLaunched ? (
        datingOn && (
          <>
            <SectionTitle title="People" />
            <Card onPress={() => router.push('/(tabs)/dating')} style={styles.datingLive}>
              <Text style={styles.datingEmoji}>💘</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.h3}>Your dates deck is live{platform.regionOnly && country ? ` in ${country.name}` : ''}</Text>
                <Text style={type.small}>Ranked by taste match, not looks.</Text>
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.muted} />
            </Card>
          </>
        )
      ) : (
        <>
          <SectionTitle title="People" />
          <PeopleComingSoon compact code={myCode} />
        </>
      )}
      <View style={{ height: 24 }} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  loadBox: { alignItems: 'center', gap: 12, maxWidth: 320 },
  centerText: { textAlign: 'center' },
  newDay: { gap: 2, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.green, backgroundColor: colors.card, paddingHorizontal: 14, paddingVertical: 10 },
  newDayTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 15 },
  refreshError: { gap: 8 },
  deckError: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, marginHorizontal: 20, marginBottom: 6, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, paddingHorizontal: 14 },
  deckErrorRetry: { fontFamily: fonts.bold, color: colors.lime, fontSize: 15 },
  content: { paddingHorizontal: 20, gap: 14 },
  // Browsers don't shrink a line by themselves: beside a streak of three digits it touched the diary button.
  todaySmall: { fontSize: 26, lineHeight: 36 },
  playHeader: { flexDirection: 'row', alignItems: 'flex-end', paddingBottom: 6 },
  diaryRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4, marginRight: 6 },
  diaryPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 7 },
  diaryText: { fontFamily: fonts.semi, color: colors.text, fontSize: 13 },
  logBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lime },
  streakPill: { backgroundColor: 'rgba(255,138,61,0.16)', borderRadius: radii.pill, paddingHorizontal: 14, paddingVertical: 8, marginBottom: 4 },
  freezeLine: { color: colors.cyan, fontSize: 14, lineHeight: 20 },
  streakText: { fontFamily: fonts.bold, color: colors.orange, fontSize: 16 },
  laterBtn: { alignSelf: 'center', marginTop: 10, padding: 6 },
  undoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 9, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card },
  undoText: { fontFamily: fonts.semi, color: colors.text, fontSize: 14, flexShrink: 1 },
  laterText: { color: colors.muted, fontSize: 13, textDecorationLine: 'underline' },
  leftCard: { borderColor: 'rgba(255,113,91,0.35)' },
  peopleRow: { gap: 12, paddingRight: 20 },
  person: { width: 96, alignItems: 'center', gap: 6, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, paddingVertical: 14, paddingHorizontal: 6 },
  personName: { fontFamily: fonts.bold, color: colors.text, fontSize: 14, maxWidth: 84 },
  sticker: { position: 'absolute', right: -4, bottom: -2, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.cardHigh, borderWidth: 2, borderColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  stickerText: { fontSize: 14 },
  addPerson: { justifyContent: 'center', borderStyle: 'dashed' },
  addCircle: { width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderColor: colors.lime, alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' },
  inviteRow: { flexDirection: 'row', gap: 8 },
  datingLive: { flexDirection: 'row', alignItems: 'center', gap: 14, borderColor: 'rgba(255,113,91,0.4)' },
  datingEmoji: { fontSize: 32 }
})
