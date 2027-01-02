import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cardDrag } from '../lib/cardDrag'
import { restoreFailed, visibleQueue } from '../lib/deckQueue'
import { createPositionStore } from '../lib/deckPositions'
import { Animated, PanResponder, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { haptic } from '../lib/haptics'
import { useScreenSize } from '../lib/screenSize'
import { markSwipeHintSeen, swipeHintSeen } from '../lib/swipeHint'
import { reactionOf, type ReactionKey } from '../lib/reactions'
import { colors, fonts, radii } from '../lib/theme'
import type { Movie, Reaction } from '../lib/types'
import { loadPosterAhead, Poster } from './ui'

type Props = {
  movies: Movie[]
  total: number
  // Someone's very first day: the first film's line says that ten films come every day.
  firstDay?: boolean
  onRate: (movie: Movie, reaction: Reaction) => Promise<void>
  // The film just answered, while it can still be taken back (a mis-swipe): shows "Undo · title".
  undoTitle?: string | null
  onUndo?: () => void
  // Today: "Finish later", on the same line, so that the poster gets the room of a second one.
  onLater?: () => void
}

// Web version: the browser leaves drags on the card to the app, instead of scrolling the page or zooming.
const dragOnly = (Platform.OS === 'web' ? { touchAction: 'none' } : null) as ViewStyle | null

// The buttons' order.
const ANSWERS: ReactionKey[] = ['hate', 'skip', 'meh', 'love']

/** So many posters are loaded ahead of the card on top. */
const AHEAD = 3
const SWIPE_X = 110
const SWIPE_Y = 120
// The ticket stub under the artwork: the film's name, its language and year, and "Admit two". Nothing covers it.
const STUB_H = 56
// The screen the first day's line needs at the normal text size, with some to spare (its words take about 302): larger
// text stops growing where it would be cut, and a narrower screen gets it one size smaller.
const FIRST_DAY_W = 330
// Narrower than this, the swipe hint is a shorter one, so that "Finish later" fits beside it.
const HINT_W = 360

export function FilmSwipeDeck({ movies, total, firstDay, onRate, undoTitle, onUndo, onLater }: Props) {
  const { width, height, fontScale } = useScreenSize()
  const fullWidth = Math.min(width - 40, 420)
  // The poster is the hero: it takes most of the screen, and gives way on short screens (below).
  const idealHeight = Math.min(Math.round(fullWidth * 1.5), Math.round(height * 0.6))
  // The height the screen leaves for the card. On short screens (a browser with its toolbars, small phones)
  // the card gives way, so the buttons, hints and "Finish later" stay above the tab bar.
  const [room, setRoom] = useState(0)
  const cardHeight = room ? Math.max(160, Math.min(idealHeight, room - 16)) : idealHeight
  // A shorter card is also narrower, so it still looks like a poster.
  const cardWidth = Math.min(fullWidth, Math.round(cardHeight / 1.25))
  const artHeight = cardHeight - STUB_H

  const [queue, setQueue] = useState<Movie[]>(movies)
  const [error, setError] = useState('')
  const [answered, setAnswered] = useState(false)
  // One drag position per film: the card that flies off keeps its own until it is removed, so it never
  // snaps back to the centre for a frame before the next film shows (see lib/deckPositions).
  const [positions] = useState(() => createPositionStore(() => new Animated.ValueXY()))
  const [idle] = useState(() => new Animated.ValueXY())
  const topId = queue[0]?.id
  const position = topId === undefined ? idle : positions.get(topId)
  const busy = useRef(false)
  // Films swiped but not yet saved: kept out of the deck even if the parent list still has them.
  const inFlight = useRef(new Set<Movie['id']>())
  // The latest queue and onRate for the swipe handlers, updated after each render (never during one).
  const queueRef = useRef(queue)
  const onRateRef = useRef(onRate)
  useLayoutEffect(() => {
    queueRef.current = queue
    onRateRef.current = onRate
  })

  useEffect(() => {
    setQueue(visibleQueue(movies, inFlight.current))
  }, [movies])

  // The next posters load while this one is looked at, so that none is waited for.
  const coming = queue.slice(1, 1 + AHEAD)
  const comingKey = coming.map((m) => m.poster_url || '').join(' ')
  const comingRef = useRef(coming)
  useLayoutEffect(() => {
    comingRef.current = coming
  })
  useEffect(() => {
    for (const movie of comingRef.current) loadPosterAhead(movie, cardWidth)
  }, [comingKey, cardWidth])

  // Until the first answer on this device, one line under the buttons says that swiping works too. The buttons
  // carry their own words, so the four answers are explained once and nothing is drawn over the poster.
  const [showHint, setShowHint] = useState(false)
  useEffect(() => {
    let live = true
    swipeHintSeen().then((seen) => {
      if (live && !seen) setShowHint(true)
    })
    return () => {
      live = false
    }
  }, [])

  // Only the film on top has a position, so one that comes to the top starts at rest: also a film that was being dragged
  // when Undo put another one over it.
  useEffect(() => {
    positions.keepOnly(queue.slice(0, 1).map((m) => m.id))
  }, [queue, positions])

  // Up is "haven't seen it" and leaves upwards; down is "seen it, so-so" and leaves downwards.
  function commit(reaction: Reaction) {
    const movie = queueRef.current[0]
    if (!movie || busy.current) return
    busy.current = true
    inFlight.current.add(movie.id)
    haptic.swipe()
    if (showHint) {
      setShowHint(false)
      markSwipeHintSeen()
    }
    const to =
      reaction === 'love' ? { x: width * 1.3, y: 40 } : reaction === 'hate' ? { x: -width * 1.3, y: 40 } : { x: 0, y: reaction === 'meh' ? height : -height }
    // This film's own position: it stays off-screen until the card is removed (no reset to the centre).
    Animated.timing(positions.get(movie.id), { toValue: to, duration: 230, useNativeDriver: true }).start(() => {
      setQueue((list) => list.filter((m) => m.id !== movie.id))
      setAnswered(true)
      busy.current = false
      setError('')
      onRateRef.current(movie, reaction)
        .then(() => {
          inFlight.current.delete(movie.id)
        })
        .catch((err) => {
          // Put the film back so nothing is lost.
          inFlight.current.delete(movie.id)
          setQueue((list) => restoreFailed(list, movie))
          setError(err instanceof Error ? err.message : 'Could not save that one. Try again.')
        })
    })
  }

  // The responder is created once; it calls the latest commit through a ref.
  const commitRef = useRef(commit)
  useLayoutEffect(() => {
    commitRef.current = commit
  })
  const responder = useMemo(() => {
    const drag = cardDrag()
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        if (busy.current || (Math.abs(g.dx) <= 6 && Math.abs(g.dy) <= 6)) return false
        drag.take(g)
        return true
      },
      onPanResponderMove: (_, g) => position.setValue(drag.moved(g)),
      onPanResponderRelease: (_, g) => {
        const { x, y } = drag.moved(g)
        if (x > SWIPE_X) return commitRef.current('love')
        if (x < -SWIPE_X) return commitRef.current('hate')
        // Up: haven't seen it. Down: seen it, so-so (counts as seen, never as liked or not).
        if (Math.abs(y) > SWIPE_Y && Math.abs(y) > Math.abs(x)) return commitRef.current(y > 0 ? 'meh' : 'skip')
        Animated.spring(position, { toValue: { x: 0, y: 0 }, friction: 6, useNativeDriver: true }).start()
      },
      onPanResponderTerminate: () => Animated.spring(position, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start()
    })
  }, [position])

  const rotate = position.x.interpolate({ inputRange: [-width, 0, width], outputRange: ['-14deg', '0deg', '14deg'] })
  const loveOpacity = position.x.interpolate({ inputRange: [20, SWIPE_X], outputRange: [0, 1], extrapolate: 'clamp' })
  const nahOpacity = position.x.interpolate({ inputRange: [-SWIPE_X, -20], outputRange: [1, 0], extrapolate: 'clamp' })
  const skipOpacity = position.y.interpolate({ inputRange: [-SWIPE_Y, -30], outputRange: [1, 0], extrapolate: 'clamp' })
  const mehOpacity = position.y.interpolate({ inputRange: [30, SWIPE_Y], outputRange: [0, 1], extrapolate: 'clamp' })
  const nextScale = position.x.interpolate({ inputRange: [-SWIPE_X, 0, SWIPE_X], outputRange: [1, 0.95, 1], extrapolate: 'clamp' })

  const done = total - queue.length
  const visible = queue.slice(0, 3)
  const slot = visible[0]?.slot
  // It takes the place of the first film's label, so the poster keeps its full size; the labels start with the second film.
  const sayTen = !!firstDay && !answered

  return (
    <View style={styles.wrap}>
      <View style={styles.progressRow} accessible accessibilityLabel={`${done} of ${total} films rated`}>
        <View style={styles.progressDots}>
          {Array.from({ length: total }, (_, i) => (
            <View key={i} style={[styles.progressDot, i < done && styles.progressDotOn, i === done && styles.progressDotNow]} />
          ))}
        </View>
        <Text style={styles.progressText}>{Math.min(done + 1, total)} of {total}</Text>
      </View>

      {/* The film's slot in today's ten; always takes one line so the card doesn't jump. */}
      <View style={styles.slotRow} accessible accessibilityLabel={slot && !sayTen ? `${slot.label}. ${slot.note || ''}` : undefined}>
        {sayTen ? (
          <Text style={[styles.firstDay, width < FIRST_DAY_W && styles.firstDaySmall]} numberOfLines={1} maxFontSizeMultiplier={Math.max(1, Math.min(1.3, width / FIRST_DAY_W))}>
            <Text style={styles.firstDayStrong}>{total} films a day.</Text> Tomorrow brings {total} new ones.
          </Text>
        ) : slot ? (
          <>
            <Text style={styles.slotLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {slot.label}
            </Text>
            {slot.note ? (
              <Text style={styles.slotNote} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {slot.note}
              </Text>
            ) : null}
          </>
        ) : null}
      </View>

      {/* On the web the cards wait for that measure, so a short window doesn't show them too big for a frame. */}
      <View
        style={[styles.cardRoom, { width: cardWidth, height: idealHeight + 16 }, Platform.OS === 'web' && !room && styles.measuring]}
        onLayout={(e) => setRoom(Math.round(e.nativeEvent.layout.height))}
      >
        {visible
          .map((movie, i) => {
            if (i === 0) {
              return (
                <Animated.View
                  key={movie.id}
                  {...responder.panHandlers}
                  style={[styles.card, dragOnly, { transform: [...position.getTranslateTransform(), { rotate }] }]}
                  accessibilityRole="adjustable"
                  accessibilityLabel={`${movie.title}, ${movie.year}. Swipe right for liked it, left for didn’t like, up for not seen, down for so-so.`}
                >
                  <TicketCard movie={movie} width={cardWidth} artHeight={artHeight} />
                  {/* Subtle, see-through feedback over the artwork while dragging: the answer it will be. */}
                  <Animated.View pointerEvents="none" style={[styles.feedback, { height: artHeight, backgroundColor: 'rgba(255,113,91,0.30)', opacity: loveOpacity }]}>
                    <FeedbackLabel reaction="love" />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.feedback, { height: artHeight, backgroundColor: 'rgba(255,107,129,0.30)', opacity: nahOpacity }]}>
                    <FeedbackLabel reaction="hate" />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.feedback, { height: artHeight, backgroundColor: 'rgba(172,155,238,0.30)', opacity: skipOpacity }]}>
                    <FeedbackLabel reaction="skip" />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.feedback, { height: artHeight, backgroundColor: 'rgba(255,200,87,0.30)', opacity: mehOpacity }]}>
                    <FeedbackLabel reaction="meh" />
                  </Animated.View>
                </Animated.View>
              )
            }
            return (
              <Animated.View
                key={movie.id}
                pointerEvents="none"
                style={[styles.card, { top: i * 8, opacity: 1 - i * 0.25, transform: [{ scale: i === 1 ? nextScale : 0.9 }] }]}
              >
                <TicketCard movie={movie} width={cardWidth} artHeight={artHeight} />
              </Animated.View>
            )
          })
          .reverse()}
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}

      {/* In the same places as the swipes: left, up, down, right. */}
      <View style={styles.actions}>
        {ANSWERS.map((key) => (
          <AnswerButton key={key} reaction={key} onPress={() => commit(key)} />
        ))}
      </View>
      {/* One line of a fixed height: the card takes the room that is left, so it would change its size with what stands here. */}
      <View style={styles.under}>
        {undoTitle && onUndo ? (
          <Pressable onPress={onUndo} style={styles.undo} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Undo your answer for ${undoTitle}`}>
            <Ionicons name="arrow-undo" size={14} color={colors.text} />
            <Text style={styles.undoText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              Undo · {undoTitle}
            </Text>
          </Pressable>
        ) : showHint ? (
          <Text style={styles.hint} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {width / Math.min(fontScale, 1.3) >= HINT_W ? 'Tap an answer, or swipe the poster' : 'Tap, or swipe the poster'}
          </Text>
        ) : null}
        {onLater ? (
          <Pressable onPress={onLater} style={styles.later} accessibilityRole="button">
            <Text style={styles.laterText} numberOfLines={1} maxFontSizeMultiplier={1.3}>Finish later</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}

// The card: the poster as the hero, with a ticket stub under it for its name, language and year.
function TicketCard({ movie, width, artHeight }: { movie: Movie; width: number; artHeight: number }) {
  const meta = [movie.origin_language, movie.year].filter(Boolean).join(' · ')
  return (
    <View style={[styles.ticket, { width }]}>
      <Poster film={movie} width={width} height={artHeight} style={styles.ticketArt} />
      <View style={styles.stub}>
        <View style={styles.stubFilm}>
          <Text style={styles.stubTitle} numberOfLines={1} maxFontSizeMultiplier={1.15}>
            {movie.title}
          </Text>
          <Text style={styles.stubMeta} numberOfLines={1} maxFontSizeMultiplier={1.15}>
            {meta}
          </Text>
        </View>
        {/* On a small phone's narrow card the film's name needs the room. */}
        {width >= 230 && <Text style={styles.stubAdmit} maxFontSizeMultiplier={1.15}>ADMIT TWO</Text>}
      </View>
    </View>
  )
}

function FeedbackLabel({ reaction }: { reaction: ReactionKey }) {
  const { icon, label } = reactionOf(reaction)
  return (
    <View style={styles.feedbackLabel}>
      <Ionicons name={icon} size={20} color={colors.text} />
      <Text style={styles.feedbackText}>{label}</Text>
    </View>
  )
}

// One answer: its button with its word under it. The word is part of the button, so tapping it counts too.
function AnswerButton({ reaction, onPress }: { reaction: ReactionKey; onPress: () => void }) {
  const { icon, label, color } = reactionOf(reaction)
  const love = reaction === 'love'
  return (
    <Pressable
      onPress={() => {
        haptic.tap()
        onPress()
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.answer, pressed && styles.answerPressed]}
    >
      <View style={[styles.answerCircle, love && styles.answerLove]}>
        <Ionicons name={icon} size={26} color={love ? colors.onLime : color} />
      </View>
      <Text style={styles.answerText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  ticket: { borderRadius: 28, overflow: 'hidden', backgroundColor: colors.cardHigh },
  ticketArt: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  stub: { height: STUB_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 18, borderTopWidth: 2, borderStyle: 'dashed', borderTopColor: colors.bg },
  stubFilm: { flex: 1, gap: 1 },
  stubTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 16 },
  stubMeta: { fontFamily: fonts.bodyMedium, color: colors.muted, fontSize: 12 },
  stubAdmit: { fontFamily: fonts.bold, color: colors.lime, fontSize: 11, letterSpacing: 1.6 },
  feedback: { position: 'absolute', top: 0, left: 0, right: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, alignItems: 'center', justifyContent: 'center' },
  feedbackLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.pill, backgroundColor: 'rgba(0,0,0,0.45)' },
  feedbackText: { fontFamily: fonts.semi, color: colors.text, fontSize: 15 },
  // The poster gets the room: this line and the answers stand closer to it than the other rows do to each other.
  slotRow: { height: 22, marginTop: -6, marginBottom: -8, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: 8 },
  slotLabel: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.lime, flexShrink: 0, maxWidth: '60%' },
  slotNote: { color: colors.muted, fontSize: 12, flexShrink: 1 },
  firstDay: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.soft },
  firstDaySmall: { fontSize: 13 },
  firstDayStrong: { fontFamily: fonts.bodySemi, color: colors.text },
  wrap: { alignItems: 'center', gap: 16, flexShrink: 1 },
  cardRoom: { flexShrink: 1 },
  measuring: { opacity: 0 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', paddingHorizontal: 20 },
  progressDots: { flex: 1, flexDirection: 'row', gap: 5 },
  progressDot: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)' },
  progressDotOn: { backgroundColor: colors.lime },
  progressDotNow: { backgroundColor: 'rgba(255,113,91,0.45)' },
  progressText: { fontFamily: fonts.semi, color: colors.muted, fontSize: 13 },
  card: { position: 'absolute', top: 0, left: 0, right: 0, borderRadius: 28, shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
  actions: { marginTop: -8, flexDirection: 'row', alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: 12 },
  // Four equal columns, never wider than the poster row, so the words don't run into each other on small phones.
  answer: { flex: 1, maxWidth: 92, alignItems: 'center', gap: 6 },
  answerPressed: { opacity: 0.7, transform: [{ scale: 0.96 }] },
  answerCircle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardHigh, borderWidth: 1, borderColor: colors.borderStrong },
  answerLove: { backgroundColor: colors.pink, borderColor: colors.pink },
  answerText: { fontFamily: fonts.semi, color: colors.text, fontSize: 13 },
  under: { height: 36, marginTop: -4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, alignSelf: 'stretch', paddingHorizontal: 16 },
  hint: { flexShrink: 1, color: colors.muted, fontSize: 13, lineHeight: 18 },
  later: { height: 44, marginVertical: -4, justifyContent: 'center', paddingHorizontal: 4 },
  laterText: { color: colors.muted, fontSize: 13, lineHeight: 18, textDecorationLine: 'underline' },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card },
  undoText: { fontFamily: fonts.semi, color: colors.text, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  error: { color: colors.red, textAlign: 'center' }
})
