import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, DrawnText, FormScroll, IconButton } from '../ui'
import { haptic } from '../../lib/haptics'
import { useScreenSize } from '../../lib/screenSize'
import { colors, radii, type } from '../../lib/theme'
import type { TopFilm } from '../../lib/topTen/films2026'
import { hasMore, tapsLeft, TOP, type Game, type Move } from '../../lib/topTen/game'
import type { Own } from '../../lib/topTen/keep'
import type { SharedFilm } from '../../lib/topTen/shared'
import { AddFilm, useBoxInSight } from './AddFilm'
import type { TicketFilm } from './FilmTicket'
import { board, hand, ink, print, red, stock, ticketSize, tilt } from './look'

const HEIGHT = 112

// Before the game: twenty films on the table in no order. Tap the ones that could make the ten, add any we missed.
export function ChooseFilms({ game, films, others, filmOf, friend, onMove, onAdd, onLeave }: { game: Game; films: TopFilm[]; others: SharedFilm[]; filmOf: Map<number, TicketFilm>; friend: string | null; onMove: (move: Move) => void; onAdd: (film: Own) => void; onLeave: () => void }) {
  const insets = useSafeAreaInsets()
  const { width } = useScreenSize()
  const { page, onPanel, onGrow } = useBoxInSight()
  const count = game.picked.length
  const taps = tapsLeft(game)
  // For the size of the letters. On a computer the scrollbar takes some of the page's width.
  const each = Math.floor((width - 36 - (width >= 480 ? 18 : 0)) * 0.48)
  return (
    <View style={styles.screen}>
      <FormScroll page={page} style={{ flex: 1 }} contentContainerStyle={[styles.page, { paddingTop: insets.top + 10 }]}>
        <View style={styles.top}>
          <Text style={styles.scribble}>{game.shown.length} films, in no order</Text>
          <IconButton icon="close" size={42} onPress={onLeave} accessibilityLabel="Close" />
        </View>
        <Text style={styles.headline} maxFontSizeMultiplier={1.3} accessibilityRole="header">WHICH ONES COULD MAKE YOUR TOP 10?</Text>
        <Text style={type.body}>
          Tap ten or so. You’ll put them in order next.{friend ? ` The films ${friend} chose are somewhere in here.` : ''}
        </Text>

        <View style={styles.grid}>
          {game.shown.map((id) => {
            const film = filmOf.get(id)!
            return <SmallTicket key={id} film={film} width={each} chosen={game.picked.includes(id)} onPress={() => onMove({ type: 'choose', id })} />
          })}
        </View>

        {hasMore(game, films) && <Button title="Show me 20 more" variant="secondary" size="md" onPress={() => onMove({ type: 'twenty' })} />}

        <View style={styles.panel} onLayout={onPanel}>
          <Text style={styles.panelTitle}>WANT TO ADD ANYTHING?</Text>
          <AddFilm films={[...filmOf.values()]} others={others} picked={game.picked} onAdd={onAdd} onGrow={onGrow} />
        </View>
      </FormScroll>

      <View style={[styles.foot, { paddingBottom: insets.bottom + 12 }]}>
        {/* The same ten seats as in the game, filling up. */}
        <View style={styles.seats} accessible accessibilityLabel={`${count} films chosen`}>
          {Array.from({ length: TOP }, (_, i) => <View key={i} style={[styles.seat, i < count && styles.seatTaken]} />)}
        </View>
        <Button title={count < 2 ? 'Tap at least two' : `Put my ${count} in order`} disabled={count < 2} onPress={() => onMove({ type: 'go' })} />
        <Text style={styles.note}>{count < 2 ? 'films you’ve seen and liked' : taps ? `about ${taps} ${taps === 1 ? 'tap' : 'taps'}` : 'nothing new to ask'}</Text>
      </View>
    </View>
  )
}

function SmallTicket({ film, width, chosen, onPress }: { film: TicketFilm; width: number; chosen: boolean; onPress: () => void }) {
  const size = ticketSize(film.title, width - 26, HEIGHT - 58, 24, 11)
  return (
    <Pressable
      onPress={() => {
        haptic.tap()
        onPress()
      }}
      accessibilityRole="checkbox"
      aria-checked={chosen} // accessibilityState says nothing on the web
      accessibilityLabel={`${film.title}${film.by ? `, ${film.by}` : ''}`}
      style={({ pressed }) => [styles.ticket, { backgroundColor: stock(film.id), transform: [{ rotate: `${tilt(film.id, 1.1)}deg` }, { scale: pressed ? 0.97 : 1 }] }]}
    >
      <DrawnText selectable={false} style={styles.small} numberOfLines={1}>{(film.language || 'Your pick').toUpperCase()}</DrawnText>
      <DrawnText selectable={false} style={[styles.title, { fontSize: size, lineHeight: Math.round(size * 1.14) }]} numberOfLines={3}>{film.title.toUpperCase()}</DrawnText>
      <DrawnText selectable={false} style={styles.by} numberOfLines={1}>{film.by || ' '}</DrawnText>
      <View style={[styles.hole, { left: -7 }]} />
      <View style={[styles.hole, { right: -7 }]} />
      {chosen && (
        <View style={styles.stamp}>
          <DrawnText selectable={false} style={styles.stampText}>I’M IN</DrawnText>
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  page: { paddingHorizontal: 18, paddingBottom: 20, gap: 14 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scribble: { fontFamily: hand, fontSize: 32, lineHeight: 34, color: colors.peach, transform: [{ rotate: '-2deg' }] },
  headline: { fontFamily: board, fontSize: 32, lineHeight: 40, color: colors.text, letterSpacing: 0.4, marginTop: -10 },
  // Shares of the page, not points: a computer's scrollbar would push the second ticket to the next row.
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12, paddingVertical: 6 },
  ticket: { width: '48%', height: HEIGHT, paddingHorizontal: 13, paddingVertical: 8, justifyContent: 'space-between', borderTopLeftRadius: 4, borderTopRightRadius: 3, borderBottomRightRadius: 5, borderBottomLeftRadius: 2, overflow: 'hidden' },
  small: { fontFamily: print, fontSize: 10.5, lineHeight: 15, letterSpacing: 1.2, color: ink, opacity: 0.8 },
  title: { fontFamily: board, color: ink, letterSpacing: 0.3 },
  by: { fontFamily: hand, fontSize: 20, lineHeight: 21, color: '#23346E' },
  hole: { position: 'absolute', top: HEIGHT / 2 - 7, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.bg },
  stamp: { position: 'absolute', right: 9, top: 4, borderWidth: 2.5, borderColor: red, borderRadius: 4, paddingHorizontal: 7, backgroundColor: 'rgba(246,236,207,0.82)', transform: [{ rotate: '-7deg' }] },
  stampText: { fontFamily: board, fontSize: 15, lineHeight: 18, letterSpacing: 1.1, color: red },
  panel: { backgroundColor: colors.card, borderRadius: radii.sm, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border },
  panelTitle: { fontFamily: print, fontSize: 16, letterSpacing: 0.8, color: colors.text },
  foot: { paddingHorizontal: 18, paddingTop: 12, gap: 10, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  seats: { flexDirection: 'row', gap: 5 },
  seat: { flex: 1, height: 10, borderTopLeftRadius: 5, borderTopRightRadius: 4, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, borderWidth: 1.5, borderColor: colors.borderStrong },
  seatTaken: { backgroundColor: colors.lime, borderColor: colors.lime },
  note: { fontFamily: hand, fontSize: 24, lineHeight: 25, color: colors.soft, textAlign: 'center' }
})
