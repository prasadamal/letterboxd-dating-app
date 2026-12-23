import { Ionicons } from '@expo/vector-icons'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { restoreFailed, visibleQueue } from '../lib/deckQueue'
import { createPositionStore } from '../lib/deckPositions'
import { Animated, PanResponder, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { haptic } from '../lib/haptics'
import { useScreenSize } from '../lib/screenSize'
import { markSwipeHintSeen, swipeHintSeen } from '../lib/swipeHint'
import { colors, fonts, radii } from '../lib/theme'
import type { Movie, Reaction } from '../lib/types'
import { IconButton, Poster } from './ui'

type Props = {
  movies: Movie[]
  total: number
  onRate: (movie: Movie, reaction: Reaction) => Promise<void>
  // The film just answered, while it can still be taken back (a mis-swipe): shows "Undo · title".
  undoTitle?: string | null
  onUndo?: () => void
}

// Web version: the browser leaves drags on the card to the app, instead of scrolling the page or zooming.
const dragOnly = (Platform.OS === 'web' ? { touchAction: 'none' } : null) as ViewStyle | null

const SWIPE_X = 110
const SWIPE_Y = 120
// The ticket stub under the artwork: language and year, and "Admit two". The guide never covers it.
const STUB_H = 40

export function FilmSwipeDeck({ movies, total, onRate, undoTitle, onUndo }: Props) {
  const { width, height } = useScreenSize()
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

  // First film ever on this device: the four directions are drawn on the card until the first answer.
  const [showGuide, setShowGuide] = useState(false)
  useEffect(() => {
    let live = true
    swipeHintSeen().then((seen) => {
      if (live && !seen) setShowGuide(true)
    })
    return () => {
      live = false
    }
  }, [])

  // Films that left the deck drop their position, so one that comes back starts at rest.
  useEffect(() => {
    positions.keepOnly(queue.map((m) => m.id))
  }, [queue, positions])

  // Up is "haven't seen it" and leaves upwards; down is "seen it, so-so" and leaves downwards.
  function commit(reaction: Reaction) {
    const movie = queueRef.current[0]
    if (!movie || busy.current) return
    busy.current = true
    inFlight.current.add(movie.id)
    haptic.swipe()
    if (showGuide) {
      setShowGuide(false)
      markSwipeHintSeen()
    }
    const to =
      reaction === 'love' ? { x: width * 1.3, y: 40 } : reaction === 'hate' ? { x: -width * 1.3, y: 40 } : { x: 0, y: reaction === 'meh' ? height : -height }
    // This film's own position: it stays off-screen until the card is removed (no reset to the centre).
    Animated.timing(positions.get(movie.id), { toValue: to, duration: 230, useNativeDriver: true }).start(() => {
      setQueue((list) => list.filter((m) => m.id !== movie.id))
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
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => !busy.current && (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6),
        onPanResponderMove: (_, g) => position.setValue({ x: g.dx, y: g.dy }),
        onPanResponderRelease: (_, g) => {
          if (g.dx > SWIPE_X) return commitRef.current('love')
          if (g.dx < -SWIPE_X) return commitRef.current('hate')
          // Up: haven't seen it. Down: seen it, so-so (counts as seen, never as liked or not).
          if (Math.abs(g.dy) > SWIPE_Y && Math.abs(g.dy) > Math.abs(g.dx)) return commitRef.current(g.dy > 0 ? 'meh' : 'skip')
          Animated.spring(position, { toValue: { x: 0, y: 0 }, friction: 6, useNativeDriver: true }).start()
        },
        onPanResponderTerminate: () => Animated.spring(position, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start()
      }),
    [position]
  )

  const rotate = position.x.interpolate({ inputRange: [-width, 0, width], outputRange: ['-14deg', '0deg', '14deg'] })
  const loveOpacity = position.x.interpolate({ inputRange: [20, SWIPE_X], outputRange: [0, 1], extrapolate: 'clamp' })
  const nahOpacity = position.x.interpolate({ inputRange: [-SWIPE_X, -20], outputRange: [1, 0], extrapolate: 'clamp' })
  const skipOpacity = position.y.interpolate({ inputRange: [-SWIPE_Y, -30], outputRange: [1, 0], extrapolate: 'clamp' })
  const mehOpacity = position.y.interpolate({ inputRange: [30, SWIPE_Y], outputRange: [0, 1], extrapolate: 'clamp' })
  const nextScale = position.x.interpolate({ inputRange: [-SWIPE_X, 0, SWIPE_X], outputRange: [1, 0.95, 1], extrapolate: 'clamp' })

  const done = total - queue.length
  const visible = queue.slice(0, 3)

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
      <View style={styles.slotRow} accessible accessibilityLabel={visible[0]?.slot ? `${visible[0].slot.label}. ${visible[0].slot.note || ''}` : undefined}>
        {visible[0]?.slot ? (
          <>
            <Text style={styles.slotLabel} numberOfLines={1}>
              {visible[0].slot.label}
            </Text>
            {visible[0].slot.note ? (
              <Text style={styles.slotNote} numberOfLines={1}>
                {visible[0].slot.note}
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
                  accessibilityLabel={`${movie.title}, ${movie.year}. Swipe right if you liked it, left if you didn't, up if you haven't seen it, down if you saw it and felt so-so.`}
                >
                  <TicketCard movie={movie} width={cardWidth} artHeight={artHeight} />
                  {/* Subtle, see-through feedback over the artwork while dragging: the answer it will be. */}
                  <Animated.View pointerEvents="none" style={[styles.feedback, { height: artHeight, backgroundColor: 'rgba(255,113,91,0.30)', opacity: loveOpacity }]}>
                    <FeedbackLabel icon="heart" label="Loved it" />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.feedback, { height: artHeight, backgroundColor: 'rgba(255,107,129,0.30)', opacity: nahOpacity }]}>
                    <FeedbackLabel icon="close" label="Didn’t like" />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.feedback, { height: artHeight, backgroundColor: 'rgba(172,155,238,0.30)', opacity: skipOpacity }]}>
                    <FeedbackLabel icon="eye-off-outline" label="Not seen" />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.feedback, { height: artHeight, backgroundColor: 'rgba(255,200,87,0.30)', opacity: mehOpacity }]}>
                    <FeedbackLabel icon="remove" label="Seen, so-so" />
                  </Animated.View>
                  {showGuide ? <SwipeGuide height={artHeight} /> : null}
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

      <View style={styles.actions}>
        <IconButton icon="close" size={64} color={colors.red} accessibilityLabel="Didn't like it" onPress={() => commit('hate')} />
        <IconButton icon="eye-off-outline" size={48} color={colors.cyan} accessibilityLabel="Haven't seen it" onPress={() => commit('skip')} />
        <IconButton icon="remove" size={48} color={colors.gold} accessibilityLabel="Seen it, so-so" onPress={() => commit('meh')} />
        <IconButton icon="heart" size={64} color={colors.onLime} background={colors.pink} border={colors.pink} accessibilityLabel="Loved it" onPress={() => commit('love')} />
      </View>
      {undoTitle && onUndo ? (
        <Pressable onPress={onUndo} style={styles.undo} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Undo your answer for ${undoTitle}`}>
          <Ionicons name="arrow-undo" size={14} color={colors.text} />
          <Text style={styles.undoText} numberOfLines={1}>
            Undo · {undoTitle}
          </Text>
        </Pressable>
      ) : (
        <Text style={styles.hint}>→ Liked it · ← Didn&apos;t · ↑ Not seen · ↓ Seen it, so-so</Text>
      )}
    </View>
  )
}

// The card: the poster as the hero, with a ticket stub under it for the language, the year and "Admit two".
function TicketCard({ movie, width, artHeight }: { movie: Movie; width: number; artHeight: number }) {
  const meta = [movie.origin_language, movie.year].filter(Boolean).join(' · ')
  return (
    <View style={[styles.ticket, { width }]}>
      <Poster film={movie} width={width} height={artHeight} style={styles.ticketArt} />
      <View style={styles.stub}>
        <Text style={styles.stubMeta} numberOfLines={1}>
          {meta}
        </Text>
        <Text style={styles.stubAdmit}>ADMIT TWO</Text>
      </View>
    </View>
  )
}

function FeedbackLabel({ icon, label }: { icon: 'heart' | 'close' | 'eye-off-outline' | 'remove'; label: string }) {
  return (
    <View style={styles.feedbackLabel}>
      <Ionicons name={icon} size={20} color={colors.text} />
      <Text style={styles.feedbackText}>{label}</Text>
    </View>
  )
}

// Drawn over the artwork of the first-ever card only, never over the stub; it lets drags through.
// The four directions sit in one stack on a dark backdrop (up and down centred, left against the left edge,
// right against the right edge), so nothing overlaps the title or the film's own text on narrow phones.
function SwipeGuide({ height }: { height: number }) {
  return (
    <View pointerEvents="none" style={[styles.guide, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <GuidePill icon="arrow-up" color={colors.cyan} label="Not seen" />
      <Text style={styles.guideTitle}>Slide to answer</Text>
      <View style={styles.guideSides}>
        <View style={styles.guideLeft}>
          <GuidePill icon="arrow-back" color={colors.red} label="Didn’t like" />
        </View>
        <View style={styles.guideRight}>
          <GuidePill icon="arrow-forward" color={colors.lime} label="Loved it" iconAfter />
        </View>
      </View>
      <GuidePill icon="arrow-down" color={colors.gold} label="Seen, so-so" />
    </View>
  )
}

function GuidePill({ icon, color, label, iconAfter }: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; iconAfter?: boolean }) {
  const arrow = <Ionicons name={icon} size={18} color={color} />
  return (
    <View style={styles.guideItem}>
      {iconAfter ? null : arrow}
      <Text style={styles.guideText} numberOfLines={1}>
        {label}
      </Text>
      {iconAfter ? arrow : null}
    </View>
  )
}

const styles = StyleSheet.create({
  guide: { position: 'absolute', top: 0, left: 0, right: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10, backgroundColor: 'rgba(16,14,24,0.92)' },
  guideTitle: { fontFamily: fonts.display, color: colors.text, fontSize: 18, textAlign: 'center' },
  guideSides: { alignSelf: 'stretch', gap: 8 },
  guideLeft: { alignItems: 'flex-start' },
  guideRight: { alignItems: 'flex-end' },
  ticket: { borderRadius: 28, overflow: 'hidden', backgroundColor: colors.cardHigh },
  ticketArt: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  stub: { height: STUB_H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, borderTopWidth: 2, borderStyle: 'dashed', borderTopColor: colors.bg },
  stubMeta: { fontFamily: fonts.semi, color: colors.text, fontSize: 13, flexShrink: 1 },
  stubAdmit: { fontFamily: fonts.bold, color: colors.lime, fontSize: 11, letterSpacing: 1.6 },
  feedback: { position: 'absolute', top: 0, left: 0, right: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, alignItems: 'center', justifyContent: 'center' },
  feedbackLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.pill, backgroundColor: 'rgba(0,0,0,0.45)' },
  feedbackText: { fontFamily: fonts.semi, color: colors.text, fontSize: 15 },
  guideItem: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: 'rgba(255,255,255,0.10)' },
  guideText: { fontFamily: fonts.semi, color: colors.text, fontSize: 12 },
  slotRow: { height: 22, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'stretch', justifyContent: 'center', paddingHorizontal: 8 },
  slotLabel: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: colors.lime, flexShrink: 0, maxWidth: '60%' },
  slotNote: { color: colors.muted, fontSize: 12, flexShrink: 1 },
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
  actions: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 4 },
  hint: { color: colors.faint, fontSize: 12, textAlign: 'center', paddingHorizontal: 24 },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card },
  undoText: { fontFamily: fonts.semi, color: colors.text, fontSize: 13, flexShrink: 1 },
  error: { color: colors.red, textAlign: 'center' }
})
