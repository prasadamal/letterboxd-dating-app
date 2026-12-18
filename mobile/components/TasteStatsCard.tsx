import { StyleSheet, Text, View } from 'react-native'
import { colors, fonts, radii, type } from '../lib/theme'
import type { TasteDna, TasteStats } from '../lib/types'

const BAR_COLORS = [colors.lime, colors.cyan, colors.gold, colors.green, colors.orange]

function Bars({ title, items }: { title: string; items: { name: string; count: number }[] }) {
  if (!items.length) return null
  const max = Math.max(...items.map((i) => i.count))
  return (
    <View style={{ gap: 8 }}>
      <Text style={type.label}>{title}</Text>
      {items.map((item, i) => (
        <View key={item.name} style={styles.barRow}>
          <Text style={styles.barLabel} numberOfLines={1}>
            {item.name}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(8, (item.count / max) * 100)}%`, backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }]} />
          </View>
          <Text style={styles.barCount}>{item.count}</Text>
        </View>
      ))}
    </View>
  )
}

const ANCHOR_ICON: Record<TasteDna['anchors'][number]['kind'], string> = { family: '🦸', director: '🎬', star: '⭐', language: '🎟️' }
const anchorLabel = (a: TasteDna['anchors'][number]) => (a.kind === 'language' ? `${a.name} cinema` : a.name)
const RANGE_NOTE: Record<NonNullable<TasteDna['range']>['label'], string> = {
  Explorer: 'You roam across cinemas',
  Focused: 'You know what you like',
  Mixed: 'A home base, with trips out'
}

// "Your taste profile": what your taste keeps coming back to (a franchise, a director, a star, a cinema),
// how wide it ranges, its style, eras, what you can't stand and what you don't watch. The same signals
// matching uses, in plain words. Works the same for a Marvel fan, a Nolan fan, a star-film fan or a
// world-cinema fan.
export function TasteDnaCard({ dna }: { dna?: TasteDna | null }) {
  if (!dna || !dna.rated) return null
  return (
    <View style={styles.card}>
      <Text style={type.label}>Your taste profile</Text>
      {dna.anchors.length > 0 && (
        <View style={styles.chips}>
          {dna.anchors.map((a) => (
            <View key={`${a.kind}:${a.name}`} style={styles.chip}>
              <Text style={styles.chipText}>
                {ANCHOR_ICON[a.kind]} {anchorLabel(a)}
              </Text>
            </View>
          ))}
        </View>
      )}
      <View style={styles.facts}>
        {dna.range && <Fact title={dna.range.label} body={`${RANGE_NOTE[dna.range.label]} · ${dna.range.cinemas} ${dna.range.cinemas === 1 ? 'cinema' : 'cinemas'}`} />}
        {dna.style && <Fact title={dna.style.label} body={`${dna.style.entertainersPercent}% big-screen entertainers`} />}
        {dna.eras.length > 0 && <Fact title={dna.eras.join(' & ')} body="Your eras" />}
      </View>
      {dna.cantStand.length > 0 && <Text style={type.small}>Can&apos;t stand: {dna.cantStand.join(', ')}</Text>}
      {dna.rarelyWatches.length > 0 && <Text style={type.small}>Rarely watch: {dna.rarelyWatches.join(', ')}</Text>}
      <Text style={styles.note}>People are matched on all of this, wherever they are and whatever they watch.</Text>
    </View>
  )
}

function Fact({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factTitle}>{title}</Text>
      <Text style={styles.factBody}>{body}</Text>
    </View>
  )
}

// Your taste at a glance: what you like by genre, language and decade (free; Letterboxd charges for stats).
export function TasteStatsCard({ stats }: { stats: TasteStats | null }) {
  if (!stats) return null
  const rated = stats.liked + stats.disliked
  if (!rated) {
    return (
      <View style={styles.card}>
        <Text style={type.small}>Rate a few films and your taste shows up here.</Text>
      </View>
    )
  }
  return (
    <View style={styles.card}>
      <View style={styles.rateRow}>
        <Text style={styles.rate}>{stats.likeRate}%</Text>
        <Text style={[type.small, { flex: 1 }]}>of the films you&apos;ve seen, you liked.</Text>
      </View>
      <Bars title="Genres you love" items={stats.topGenres} />
      <Bars title="Languages" items={stats.topLanguages} />
      <Bars title="Decades" items={stats.topDecades} />
      {stats.leastLikedGenres.length > 0 && (
        <Text style={type.small}>Not your thing: {stats.leastLikedGenres.map((g) => g.name).join(', ')}</Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.cardHigh, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: colors.border },
  chipText: { color: colors.text, fontSize: 13, fontFamily: fonts.semi },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fact: { flexGrow: 1, flexBasis: 120, backgroundColor: colors.cardHigh, borderRadius: radii.md, padding: 12, gap: 2 },
  factTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 16 },
  factBody: { color: colors.muted, fontSize: 12 },
  note: { color: colors.faint, fontSize: 12 },
  card: { backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 16 },
  rateRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rate: { fontFamily: fonts.display, color: colors.lime, fontSize: 36, letterSpacing: -1.2 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  barLabel: { color: colors.text, width: 92, fontSize: 13 },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.06)', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5 },
  barCount: { fontFamily: fonts.semi, color: colors.muted, width: 28, textAlign: 'right', fontSize: 12 }
})
