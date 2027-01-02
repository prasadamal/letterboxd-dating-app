import { Pressable, StyleSheet, Text, View } from 'react-native'
import { haptic } from '../lib/haptics'
import type { ListFilm } from '../lib/filmLists'
import { outLabel } from '../lib/outDate'
import { colors, fonts, radii } from '../lib/theme'
import { Poster } from './ui'

const GAP = 9
const COLUMNS = 3
const LINE = 2

/** A film list as posters, three in a row, each with its number. `onPick`: the films are buttons, and `picked` is the one tapped. */
export function FilmWall({ films, width, picked, onPick }: { films: ListFilm[]; width: number; picked?: number | null; onPick?: (film: ListFilm) => void }) {
  const poster = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS)
  return (
    <View style={styles.wall} testID="film-wall">
      {films.map((film, i) => {
        const name = `${i + 1}. ${film.title}${film.upcoming ? `. ${outLabel(film.upcoming)}` : ''}`
        const inside = (
          <>
            {/* The line lies round the poster, not in it: inside, the poster's own colours would show through on every film. */}
            <View style={[styles.frame, picked === film.id && styles.picked]}>
              <Poster film={{ ...film, origin_language: film.origin_language ?? undefined }} width={poster - 2 * LINE} height={Math.round((poster - 2 * LINE) * 1.5)} style={{ borderRadius: 10 }} />
            </View>
            <View style={styles.numberRow}>
              <Text style={styles.number} maxFontSizeMultiplier={1.2}>{i + 1}</Text>
            </View>
          </>
        )
        if (!onPick) {
          return (
            <View key={film.id} style={{ width: poster }} accessible accessibilityRole="image" accessibilityLabel={name}>
              {inside}
            </View>
          )
        }
        return (
          <Pressable
            key={film.id}
            onPress={() => {
              haptic.select()
              onPick(film)
            }}
            accessibilityRole="button"
            accessibilityLabel={`${name}. Move or take out`}
            aria-expanded={picked === film.id}
            style={({ pressed }) => [{ width: poster }, pressed && { opacity: 0.8 }]}
          >
            {inside}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  wall: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: 10 },
  frame: { borderRadius: 12, borderWidth: LINE, borderColor: 'transparent' },
  picked: { borderColor: colors.lime },
  // Half over the poster's lower edge.
  numberRow: { alignItems: 'center', marginTop: -16 },
  number: {
    minWidth: 32, textAlign: 'center', fontFamily: fonts.bold, fontSize: 15, lineHeight: 26, paddingHorizontal: 7, color: colors.bg, backgroundColor: '#F6ECCF',
    borderRadius: radii.pill, borderWidth: 3, borderColor: colors.bg, overflow: 'hidden'
  }
})
