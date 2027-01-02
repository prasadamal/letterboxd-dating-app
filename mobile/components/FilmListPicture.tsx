import { forwardRef } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { filmsCount, wallOf, type FilmList } from '../lib/filmLists'
import { WEB_URL } from '../lib/profileOptions'
import { colors, fonts } from '../lib/theme'
import { DrawnText, Poster } from './ui'

// A film list as one picture for a status or a story: the title, every film as a numbered poster, and the address. Drawn at one
// size, like the other pictures (StoryCards.tsx), so the posters get smaller as the list gets longer.
const W = 300
const H = 533
const SIDE = 18
const TOP = 22
const HEAD = 74
const FOOT = 42
const GAP = 7

export const FilmListPicture = forwardRef<View, { list: Pick<FilmList, 'title' | 'by' | 'films'> }>(function FilmListPicture({ list }, ref) {
  const badge = list.films.length > 12 ? 16 : 20
  const { columns, poster } = wallOf(list.films.length, W - 2 * SIDE, H - TOP - HEAD - FOOT, GAP, badge / 2 + 5)
  const size = list.title.length > 40 ? 17 : list.title.length > 24 ? 21 : 26
  const rows = Array.from({ length: Math.ceil(list.films.length / columns) }, (_, row) => list.films.slice(row * columns, row * columns + columns))
  return (
    <View ref={ref} collapsable={false} testID="list-picture" style={styles.card}>
      <View style={styles.head}>
        <DrawnText style={[styles.title, { fontSize: size, lineHeight: Math.round(size * 1.14) }]} numberOfLines={2}>{list.title}</DrawnText>
        <DrawnText style={styles.by} numberOfLines={1}>{list.by} · {filmsCount(list.films.length)}</DrawnText>
      </View>
      <View style={styles.wall}>
        {rows.map((films, row) => (
          <View key={row} style={{ flexDirection: 'row', gap: GAP }}>
            {films.map((film, i) => (
              <View key={film.id} style={{ width: poster, height: Math.round(poster * 1.5) + badge / 2 + 5 }}>
                <Poster film={{ ...film, origin_language: film.origin_language ?? undefined }} width={poster} height={Math.round(poster * 1.5)} style={{ borderRadius: poster < 70 ? 5 : 9 }} />
                <View style={[styles.badge, { top: Math.round(poster * 1.5) - badge / 2 - 2, left: (poster - badge - 8) / 2, width: badge + 8, height: badge + 4 }]}>
                  <DrawnText style={[styles.number, { fontSize: badge * 0.62, lineHeight: badge }]}>{row * columns + i + 1}</DrawnText>
                </View>
              </View>
            ))}
          </View>
        ))}
      </View>
      <View style={styles.foot}>
        <Image source={require('../assets/brand-mark.png')} style={styles.mark} />
        <DrawnText style={styles.address}>{WEB_URL.replace(/^https?:\/\//, '')}</DrawnText>
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  card: { width: W, height: H, paddingHorizontal: SIDE, paddingTop: TOP, backgroundColor: colors.bg, overflow: 'hidden' },
  head: { height: HEAD, gap: 4 },
  title: { fontFamily: fonts.display, color: colors.text, letterSpacing: -0.5 },
  by: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 16, color: colors.muted },
  wall: { flex: 1, gap: 0, alignItems: 'flex-start', justifyContent: 'center' },
  badge: { position: 'absolute', borderRadius: 999, backgroundColor: '#F6ECCF', borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  number: { fontFamily: fonts.bold, color: colors.bg, textAlign: 'center' },
  foot: { height: FOOT, flexDirection: 'row', alignItems: 'center', gap: 7 },
  // The mark's own shape: shared from a browser it would be blurred in any other (lib/shareImage.web.ts).
  mark: { width: 22, height: 20 },
  address: { fontFamily: fonts.semi, fontSize: 12, color: colors.soft }
})
