import { useFonts } from 'expo-font'
import { StyleSheet, Text, View } from 'react-native'
import { colors, type } from '../../lib/theme'
import { FILMS_2026 } from '../../lib/topTen/films2026'
import type { Kept } from '../../lib/topTen/keep'
import { Button, Card, DrawnText } from '../ui'
import type { TicketFilm } from './FilmTicket'
import { board, hand, ink, print, stock, ticketSize, topTenFonts } from './look'

const WIDTH = 122
const HEIGHT = 92
// Before someone has a list: three films from three corners of the year.
const SAMPLE = [8, 2, 69]
const LEAN = ['-5deg', '1deg', '5deg']

// The way into "My top 10 of 2026" from the People tab. Once a list is finished here, it shows their number 1.
export function TopTenCard({ kept, onPress }: { kept: Kept | null; onPress: () => void }) {
  // The game's own letters. In a browser the card is there before they arrive; phones have them from the start.
  useFonts(topTenFonts)
  const films = new Map<number, TicketFilm>([...FILMS_2026, ...(kept?.own || [])].map((f) => [f.id, f]))
  const top = kept?.game.phase === 'done' ? kept.game.top.map((id) => films.get(id)!) : []
  const best = top[0]
  const shown = top.length > 2 ? [top[1], top[0], top[2]] : SAMPLE.map((id) => films.get(id)!)
  return (
    <Card style={styles.card}>
      <View style={styles.fan} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {shown.map((film, i) => (
          <MiniTicket key={film.id} film={film} tucked={i === 2} style={{ transform: [{ rotate: LEAN[i] }], zIndex: i === 1 ? 1 : 0, marginLeft: i ? '-4%' : 0 }} />
        ))}
      </View>
      <Text style={styles.scribble}>{best ? 'your number 1 is' : 'the year in films, yours'}</Text>
      <Text style={styles.title} accessibilityRole="header">{best ? (best.short || best.title).toUpperCase() : 'MY TOP 10 OF 2026'}</Text>
      <Text style={type.small}>
        {best
          ? 'Share your list, or dare a friend to make theirs and see how close you are.'
          : 'Choose your films, then tap the one you liked more until your ten are in order. Dare a friend to beat it.'}
      </Text>
      <Button title={best ? 'See my top 10' : kept ? 'Carry on with my top 10' : 'Make my top 10'} icon="ticket" variant="secondary" onPress={onPress} />
    </Card>
  )
}

// The last ticket lies partly under the middle one, so its words start further in.
function MiniTicket({ film, style, tucked }: { film: TicketFilm; style: object; tucked: boolean }) {
  const left = tucked ? 24 : 13
  const size = ticketSize(film.title, WIDTH - 13 - left, HEIGHT - 58, 24, 11)
  return (
    <View style={[styles.ticket, { backgroundColor: stock(film.id), paddingLeft: left }, style]}>
      <DrawnText style={styles.small} numberOfLines={1}>{(film.language || 'Your pick').toUpperCase()}</DrawnText>
      <DrawnText style={[styles.film, { fontSize: size, lineHeight: Math.round(size * 1.14) }]} numberOfLines={3}>{film.title.toUpperCase()}</DrawnText>
      <DrawnText style={styles.by} numberOfLines={1}>{film.by || ' '}</DrawnText>
      <View style={[styles.hole, { left: -7 }]} />
      <View style={[styles.hole, { right: -7 }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  // Three tickets of 36% that overlap by 4% fill the card exactly.
  fan: { flexDirection: 'row', marginHorizontal: -4, paddingVertical: 8 },
  ticket: { width: '36%', height: HEIGHT, paddingRight: 13, paddingVertical: 8, justifyContent: 'space-between', borderTopLeftRadius: 4, borderTopRightRadius: 3, borderBottomRightRadius: 5, borderBottomLeftRadius: 2, overflow: 'hidden' },
  small: { fontFamily: print, fontSize: 10.5, lineHeight: 15, letterSpacing: 1.2, color: ink, opacity: 0.8 },
  film: { fontFamily: board, color: ink, letterSpacing: 0.3 },
  by: { fontFamily: hand, fontSize: 20, lineHeight: 21, color: '#23346E' },
  hole: { position: 'absolute', top: HEIGHT / 2 - 7, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.card },
  scribble: { fontFamily: hand, fontSize: 32, lineHeight: 34, color: colors.peach, transform: [{ rotate: '-2deg' }], alignSelf: 'flex-start' },
  title: { fontFamily: board, fontSize: 30, lineHeight: 38, letterSpacing: 0.4, color: colors.text }
})
