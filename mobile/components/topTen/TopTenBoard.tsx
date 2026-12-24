import { forwardRef } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { WEB_URL } from '../../lib/profileOptions'
import { DrawnText } from '../ui'
import { board, boardSize, hand, ink, paper, plum, print, red } from './look'

// The finished ten on a cinema letter board, story-shaped (9:16) at a fixed size so the shared picture is the
// same from every phone. Titles only, no posters: nothing on it belongs to a studio.
// Never scaled on screen: the browser's picture-taking measures a scaled view wrongly.
const BOARD_W = 320
const BOARD_H = 569
const FRAME_W = 296
const INNER = FRAME_W - 2 * 16
const ACROSS = 14
const DOWN = 21

function Bulbs({ frameHeight }: { frameHeight: number }) {
  const spots: { left: number; top: number }[] = []
  for (let i = 0; i < ACROSS; i++) {
    const left = 5 + (i * (FRAME_W - 16)) / (ACROSS - 1)
    spots.push({ left, top: 5 }, { left, top: frameHeight - 11 })
  }
  for (let i = 1; i < DOWN - 1; i++) {
    const top = 5 + (i * (frameHeight - 16)) / (DOWN - 1)
    spots.push({ left: 5, top }, { left: FRAME_W - 11, top })
  }
  // One bulb is always out.
  return spots.map((spot, i) => <View key={i} style={[styles.bulb, spot, i === 9 && { backgroundColor: '#5E1220' }]} />)
}

export const TopTenBoard = forwardRef<View, { titles: string[]; name: string; line: string }>(function TopTenBoard({ titles, name, line }, ref) {
  const rowHeight = Math.min(42, Math.floor(350 / Math.max(titles.length, 6)))
  const frameHeight = 32 + 66 + titles.length * rowHeight + 8
  const heading = name ? `${name}’s top ${titles.length}` : `My top ${titles.length}`
  return (
    <View ref={ref} collapsable={false} testID="top10-board" style={styles.card}>
      <View style={[styles.frame, { height: frameHeight }]}>
        <Bulbs frameHeight={frameHeight} />
        <View style={styles.inner}>
          <View style={styles.heading}>
            <DrawnText style={[styles.headingText, { fontSize: boardSize(heading, INNER - 24, 31) }]} numberOfLines={1}>
              {heading.toUpperCase()}
            </DrawnText>
            <DrawnText style={styles.year}>OF 2026</DrawnText>
          </View>
          {titles.map((title, i) => (
            <View key={i} style={[styles.row, { height: rowHeight }]}>
              <DrawnText style={[styles.number, i === 0 && { color: red }]}>{i + 1}</DrawnText>
              <DrawnText style={[styles.title, { fontSize: boardSize(title, INNER - 46, i === 0 ? 21 : 18.5), marginTop: i % 3 === 1 ? 1 : 0 }, i === 0 && { color: red }]} numberOfLines={1}>
                {title.toUpperCase()}
              </DrawnText>
            </View>
          ))}
        </View>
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
  card: { width: BOARD_W, height: BOARD_H, backgroundColor: plum, alignItems: 'center', justifyContent: 'center', gap: 11, overflow: 'hidden' },
  frame: { width: FRAME_W, backgroundColor: '#8E1B2C', borderRadius: 5, padding: 16 },
  bulb: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFE7A0' },
  inner: { flex: 1, backgroundColor: paper, borderRadius: 2 },
  heading: { height: 66, paddingHorizontal: 12, justifyContent: 'center' },
  headingText: { fontFamily: board, color: ink, letterSpacing: 1, lineHeight: 36 },
  year: { fontFamily: print, color: red, fontSize: 13, letterSpacing: 4, lineHeight: 17 },
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#CFC39C', paddingHorizontal: 11 },
  number: { width: 24, fontFamily: print, fontSize: 16, color: '#6E644B' },
  title: { flex: 1, fontFamily: board, color: ink, letterSpacing: 0.6 },
  line: { fontFamily: hand, fontSize: 28, lineHeight: 30, color: '#F6ECCF', transform: [{ rotate: '-2deg' }] },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  mark: { width: 24, height: 22 },
  address: { fontFamily: print, fontSize: 15, letterSpacing: 0.4, color: '#F6ECCF' }
})
