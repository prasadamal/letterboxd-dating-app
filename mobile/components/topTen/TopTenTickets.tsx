import { forwardRef } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { WEB_URL } from '../../lib/profileOptions'
import { DrawnText } from '../ui'
import type { TicketFilm } from './FilmTicket'
import { board, boardSize, hand, ink, paper, plum, print, red, ticketSize } from './look'
import { Perforation } from './Perforation'

// The finished ten as a stack of tickets, the first one big: the second look of the picture, as big as the letter board
// (TopTenBoard) and drawn by the same rules: a fixed size, never scaled on screen, titles only and no posters.
const WIDTH = 286
const FIRST_H = 128
const NUMBER_W = 78
const BY_W = 100
const ROW_W = 276
const ROWS_H = 294
const GAP = 3

// Paper for the second to the tenth film, how far each lies to the right, and how crooked.
const ROLLS = ['#A9D0BE', '#F3B49F', '#B4BEE6', '#F4D27A', '#D8C4EA', '#F2A66B', '#E9DFC8', '#E9A3A6', '#B9C2A4']
const ASIDE = [0, 9, 3, 10, 0, 7, 2, 10, 4]
const LEAN = [-0.9, 0.8, -0.5, 1, -0.7, 0.6, -1, 0.7, -0.4]

export const TopTenTickets = forwardRef<View, { films: TicketFilm[]; name: string; line: string }>(function TopTenTickets({ films, name, line }, ref) {
  const [first, ...rest] = films
  const heading = (name ? `${name}’s top ${films.length}` : `My top ${films.length}`).toUpperCase()
  const rowHeight = Math.min(38, Math.floor(ROWS_H / Math.max(1, rest.length)) - GAP)
  const title = first.title.toUpperCase()
  const titleSize = ticketSize(title, WIDTH - NUMBER_W - 28, 66, 32, 13)
  // One name, small enough to leave the stamp its corner. A long one stays away: cut in half it is nobody's.
  const by = first.by?.split(/, | & /)[0] ?? ''
  const bySize = Math.min(23, Math.floor((BY_W / Math.max(1, by.length) / 0.37) * 2) / 2)
  return (
    <View ref={ref} collapsable={false} testID="top10-tickets" style={styles.card}>
      <View style={styles.top}>
        <DrawnText style={[styles.heading, { fontSize: boardSize(heading, WIDTH - 58, 38) }]} numberOfLines={1}>{heading}</DrawnText>
        <DrawnText style={styles.year}>2026</DrawnText>
      </View>

      <View style={styles.first}>
        <View style={[styles.shade, styles.firstCorners, { top: 4, bottom: -4 }]} />
        <View style={[styles.firstPaper, styles.firstCorners]}>
          <DrawnText style={styles.one}>1</DrawnText>
          <Perforation height={106} />
          <View style={styles.firstText}>
            <DrawnText style={styles.small} numberOfLines={1}>{(first.language || 'My pick').toUpperCase()} · 2026</DrawnText>
            <DrawnText style={[styles.firstTitle, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.14) }]} numberOfLines={3}>{title}</DrawnText>
            <DrawnText style={[styles.by, { fontSize: bySize }]} numberOfLines={1}>{bySize >= 13 ? by : ' '}</DrawnText>
          </View>
          <View style={[styles.hole, { top: -8 }]} />
          <View style={[styles.hole, { bottom: -8 }]} />
          <View style={styles.stamp}>
            <DrawnText style={styles.stampText}>THE ONE</DrawnText>
          </View>
        </View>
      </View>

      <View style={{ gap: GAP }}>
        {rest.map((film, i) => {
          const words = (film.short || film.title).toUpperCase()
          return (
            <View key={film.id} style={{ width: ROW_W, height: rowHeight, marginLeft: ASIDE[i], transform: [{ rotate: `${LEAN[i]}deg` }] }}>
              <View style={[styles.shade, styles.rowCorners, { top: 2, bottom: -2 }]} />
              <View style={[styles.row, styles.rowCorners, { backgroundColor: ROLLS[i] }]}>
                <DrawnText style={styles.number}>{i + 2}</DrawnText>
                <Perforation height={21} />
                <DrawnText style={[styles.title, { fontSize: boardSize(words, ROW_W - 62, 17.5) }]} numberOfLines={1}>{words}</DrawnText>
              </View>
            </View>
          )
        })}
      </View>

      <DrawnText style={styles.line}>{line}</DrawnText>
      <View style={styles.footer}>
        <Image source={require('../../assets/brand-mark.png')} style={styles.mark} />
        <DrawnText style={styles.address}>{WEB_URL.replace(/^https?:\/\//, '')}/top10</DrawnText>
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  card: { width: 320, height: 569, backgroundColor: plum, paddingHorizontal: 17, justifyContent: 'center', overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 46 },
  heading: { flexShrink: 1, fontFamily: board, color: paper, letterSpacing: 0.4, lineHeight: 46 },
  year: { fontFamily: print, color: '#FF8A73', fontSize: 17, lineHeight: 22, letterSpacing: 0.6 },
  first: { width: WIDTH, height: FIRST_H, marginTop: 5, marginBottom: 12, transform: [{ rotate: '-1.6deg' }] },
  firstPaper: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#F4D27A', overflow: 'hidden' },
  firstCorners: { borderTopLeftRadius: 6, borderTopRightRadius: 4, borderBottomRightRadius: 7, borderBottomLeftRadius: 3 },
  rowCorners: { borderTopLeftRadius: 4, borderTopRightRadius: 3, borderBottomRightRadius: 5, borderBottomLeftRadius: 2 },
  shade: { position: 'absolute', left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.3)' },
  one: { width: NUMBER_W, textAlign: 'center', fontFamily: board, fontSize: 100, lineHeight: FIRST_H, color: red },
  firstText: { flex: 1, alignSelf: 'stretch', paddingLeft: 14, paddingRight: 9, paddingTop: 9, paddingBottom: 7, justifyContent: 'space-between' },
  small: { fontFamily: print, fontSize: 11.5, lineHeight: 16, letterSpacing: 1, color: '#4A3F33' },
  firstTitle: { fontFamily: board, color: ink, letterSpacing: 0.3 },
  by: { fontFamily: hand, fontSize: 23, lineHeight: 29, marginTop: -3, marginBottom: -3, color: '#23346E', marginRight: 72 },
  hole: { position: 'absolute', left: NUMBER_W - 7, width: 16, height: 16, borderRadius: 8, backgroundColor: plum },
  stamp: { position: 'absolute', right: 9, bottom: 9, borderWidth: 2.5, borderColor: red, borderRadius: 4, paddingHorizontal: 7, transform: [{ rotate: '-9deg' }] },
  stampText: { fontFamily: board, fontSize: 15, lineHeight: 21, letterSpacing: 0.9, color: red },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  number: { width: 37, textAlign: 'center', fontFamily: board, fontSize: 17.5, lineHeight: 26, color: ink },
  title: { flex: 1, paddingLeft: 11, paddingRight: 8, fontFamily: board, lineHeight: 26, letterSpacing: 0.35, color: ink },
  line: { marginTop: 8, textAlign: 'center', fontFamily: hand, fontSize: 27, lineHeight: 27, color: paper, transform: [{ rotate: '-1.5deg' }] },
  footer: { marginTop: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  mark: { width: 24, height: 22 },
  address: { fontFamily: print, fontSize: 15, letterSpacing: 0.3, color: paper }
})
