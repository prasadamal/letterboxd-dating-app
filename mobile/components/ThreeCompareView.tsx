import { StyleSheet, Text, View } from 'react-native'
import { compareThree, type Answer, type CompareFilm } from '../lib/threeCompare'
import { colors, fonts, radii, type } from '../lib/theme'
import { Poster } from './ui'
import { ReactionPill } from './ReactionPill'

type Film = CompareFilm & { year?: number | null; genres?: string[]; origin_language?: string; poster_url?: string | null }

/**
 * The reader's answers (`a`, shown as `aName`, usually "You") beside another person's (`b`).
 * Two people's answers to the same few films, side by side, led by the films that matter: one both
 * loved, one they split on, and something to watch next. A category with no film is left out.
 * `aName` is the reader ("You"), `bName` the other person.
 */
export function ThreeCompareView({ films, a, b, aName, bName }: { films: Film[]; a: Record<number, Answer>; b: Record<number, Answer>; aName: string; bName: string }) {
  const out = compareThree(films, a, b)
  const highlights: { label: string; film: CompareFilm }[] = []
  if (out.bothLoved) highlights.push({ label: 'You both loved', film: out.bothLoved })
  if (out.split) highlights.push({ label: 'You split on', film: out.split })
  if (out.nextWatch) {
    const label =
      out.nextWatch.forWhom === 'both'
        ? 'Watch next together: neither of you has seen it'
        : out.nextWatch.forWhom === 'a'
          ? `Watch next: ${bName} loved it`
          : `Watch next for ${bName}: you loved it`
    highlights.push({ label, film: out.nextWatch.film })
  }
  const filmOf = (id: number) => films.find((f) => f.id === id)
  return (
    <View style={styles.wrap}>
      {highlights.map((h) => (
        <View key={h.label} style={styles.highlight}>
          <Text style={type.label}>{h.label}</Text>
          <Text style={styles.highlightTitle}>{h.film.title}</Text>
        </View>
      ))}
      <View style={styles.headRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.posterCol} />
        <Text style={[styles.who, styles.col]}>{aName}</Text>
        <Text style={[styles.who, styles.col]}>{bName}</Text>
      </View>
      {out.rows.map((row) => {
        const film = filmOf(row.film.id)
        return (
          <View key={row.film.id} style={styles.row} accessible accessibilityLabel={`${row.film.title}`}>
            <View style={styles.posterCol}>{film ? <Poster film={film} width={44} variant="thumb" /> : null}</View>
            <View style={styles.col}>
              <ReactionPill reaction={row.a} who={aName} />
            </View>
            <View style={styles.col}>
              <ReactionPill reaction={row.b} who={bName} />
            </View>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  highlight: { backgroundColor: colors.cardHigh, borderRadius: radii.md, padding: 12, gap: 2 },
  highlightTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  posterCol: { width: 44 },
  col: { flex: 1 },
  who: { fontFamily: fonts.semi, fontSize: 13, color: colors.muted }
})
