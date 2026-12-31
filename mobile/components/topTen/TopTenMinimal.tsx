import { forwardRef } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { WEB_URL } from '../../lib/profileOptions'
import { fonts } from '../../lib/theme'
import { DrawnText } from '../ui'
import type { TicketFilm } from './FilmTicket'
import { bigTitle, PITCH, quietSize, red, TIGHT } from './look'

// The finished ten with one big film: the third look of the picture, as big as the letter board (TopTenBoard) and drawn
// by the same rules: a fixed size, never scaled on screen, titles only and no posters.
const INNER = 264
const ROW_H = 26
const NUMBER_W = 27
// What the title gets of the height: all but the margins, the heading, its number, the list and the foot.
const ROOM = 569 - 30 - 26 - 18 - 41 - 32 - 34 - 22
// The letters' own height is more than the lines are apart, so that no tail or accent is cut on Android.
const LETTERS = 1.3

export const TopTenMinimal = forwardRef<View, { films: TicketFilm[]; name: string }>(function TopTenMinimal({ films, name }, ref) {
  const [first, ...rest] = films
  const { size, lines } = bigTitle(first.title, INNER, ROOM - rest.length * ROW_H)
  const tall = Math.ceil(size * LETTERS)
  const closer = Math.round(size * PITCH) - tall
  return (
    <View ref={ref} collapsable={false} testID="top10-minimal" style={styles.card}>
      <View style={styles.top}>
        <DrawnText style={styles.heading} numberOfLines={1}>{name ? `${name}’s` : 'My'} top {films.length}</DrawnText>
        <DrawnText style={styles.year}>2026</DrawnText>
      </View>

      <View style={styles.middle}>
        <DrawnText style={styles.one}>1</DrawnText>
        <View accessible accessibilityLabel={first.title} style={{ marginVertical: Math.round(closer / 2) }}>
          {lines.map((line, i) => (
            <DrawnText key={i} style={[styles.title, { fontSize: size, lineHeight: tall, letterSpacing: -TIGHT * size, marginTop: i ? closer : 0 }]} numberOfLines={1}>{line}</DrawnText>
          ))}
        </View>
        <View style={styles.list}>
          {rest.map((film, i) => {
            const title = film.short || film.title
            return (
              <View key={film.id} style={styles.row}>
                <DrawnText style={styles.number}>{i + 2}</DrawnText>
                <DrawnText style={[styles.film, { fontSize: quietSize(title, INNER - NUMBER_W - 2, 17) }]} numberOfLines={1}>{title}</DrawnText>
              </View>
            )
          })}
        </View>
      </View>

      <DrawnText style={styles.line}>Yes, in that order.</DrawnText>
      <View style={styles.footer}>
        <Image source={require('../../assets/brand-mark.png')} style={styles.mark} />
        <DrawnText style={styles.address}>{WEB_URL.replace(/^https?:\/\//, '')}/top10</DrawnText>
      </View>
    </View>
  )
})

const ink = '#17151D'
const quiet = '#635E5E'

const styles = StyleSheet.create({
  card: { width: 320, height: 569, backgroundColor: '#F7EBDD', paddingTop: 30, paddingBottom: 26, paddingHorizontal: 28, overflow: 'hidden' },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  heading: { flexShrink: 1, fontFamily: fonts.semi, fontSize: 14.5, lineHeight: 18, color: ink },
  year: { fontFamily: fonts.medium, fontSize: 14.5, lineHeight: 18, color: quiet },
  middle: { flex: 1, justifyContent: 'center', paddingTop: 20 },
  one: { fontFamily: fonts.bold, fontSize: 14.5, lineHeight: 18, marginBottom: 3, color: red },
  // The box is wider than the words may be: a browser that draws them a hair wider doesn't cut the last letter.
  title: { width: INNER + 20, marginRight: -20, fontFamily: fonts.bold, color: ink },
  list: { marginTop: 20, paddingBottom: 12 },
  row: { height: ROW_H, flexDirection: 'row', alignItems: 'center' },
  number: { width: NUMBER_W, fontFamily: fonts.medium, fontSize: 13, lineHeight: 22, color: quiet },
  film: { flex: 1, fontFamily: fonts.medium, lineHeight: 24, color: ink },
  line: { marginBottom: 16, fontFamily: fonts.medium, fontSize: 14, lineHeight: 18, color: quiet },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  mark: { width: 24, height: 22 },
  address: { fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 18, color: quiet }
})
