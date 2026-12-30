import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { stampNextLine, stampProgress, stampTitle, TIER_COLORS, type StampLine } from '../lib/filmStamps'
import { colors, fonts, radii, type } from '../lib/theme'
import type { Stamp, StampBadge, StampTier } from '../lib/types'
import { Card, ProgressBar, SectionTitle } from './ui'

/** The round stamp itself: its mark on its tier's colour, or greyed while locked. */
export function StampMark({ glyph, tier, size = 54 }: { glyph: string; tier: StampTier | null; size?: number }) {
  const fill = tier ? TIER_COLORS[tier] : colors.cardHigh
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size / 2, backgroundColor: fill }]} importantForAccessibility="no-hide-descendants">
      <View style={[styles.perf, { borderRadius: size / 2, borderColor: tier ? 'rgba(23,21,29,0.35)' : colors.border }]} />
      <Text style={[styles.glyph, { fontSize: Math.round(size * 0.36), color: tier ? colors.bg : colors.muted }]} numberOfLines={1} adjustsFontSizeToFit>
        {glyph}
      </Text>
    </View>
  )
}

/** Up to three stamps in a row, as others see them (taste card, compare, preview). */
export function PinnedStamps({ stamps, title = 'Stamps' }: { stamps?: StampBadge[] | null; title?: string }) {
  if (!stamps?.length) return null
  return (
    <View style={styles.pinned}>
      <Text style={type.label}>{title}</Text>
      <View style={styles.row}>
        {stamps.slice(0, 3).map((s) => (
          <View key={s.key} style={styles.pin} accessible accessibilityLabel={stampTitle(s)}>
            <StampMark glyph={s.glyph} tier={s.tier} size={44} />
            <Text style={styles.pinText} numberOfLines={2}>
              {stampTitle(s)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  )
}

/** On You, under the level: the stamps others see, the closest next one and the way into the stamp book. */
export function StampShelf({ stamps, shown, nextStamp }: { stamps?: Stamp[]; shown?: StampBadge[]; nextStamp?: Stamp | null }) {
  const router = useRouter()
  if (!stamps?.length) return null
  const held = stamps.filter((s) => s.tier).length
  const open = () => router.push('/stamps')
  return (
    <>
      <SectionTitle title={held ? `Stamps · ${held}` : 'Stamps'} action="See all" onAction={open} />
      <Card onPress={open} style={{ gap: 12 }}>
        {shown?.length ? (
          <View style={styles.row}>
            {shown.map((s) => (
              <View key={s.key} style={styles.pin} accessible accessibilityLabel={stampTitle(s)}>
                <StampMark glyph={s.glyph} tier={s.tier} size={48} />
                <Text style={styles.pinText} numberOfLines={2}>
                  {stampTitle(s)}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={type.body}>Rate films you’ve seen to earn bronze, silver and gold stamps for cinemas, directors and decades.</Text>
        )}
        {nextStamp ? (
          <View style={styles.next}>
            <StampMark glyph={nextStamp.glyph} tier={nextStamp.tier} size={36} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.strong}>{stampNextLine(nextStamp)}</Text>
              <ProgressBar value={stampProgress(nextStamp)} label={stampNextLine(nextStamp)} height={6} />
            </View>
          </View>
        ) : null}
        <Text style={type.small}>Others see {shown?.length ? 'these' : 'your best three'}. Choose which in the stamp book.</Text>
      </Card>
    </>
  )
}

/** Above Today's films: the stamp a film or two away, or the one just earned. */
export function NextStampLine({ line: { stamp, earned }, onPress }: { line: StampLine; onPress?: () => void }) {
  const words = earned ? `Stamp earned: ${stampTitle({ name: stamp.name, tier: earned })}` : stampNextLine(stamp)
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLiveRegion="polite" accessibilityLabel={words} style={({ pressed }) => [styles.nudge, pressed && { opacity: 0.85 }]}>
      <StampMark glyph={stamp.glyph} tier={stamp.next?.tier ?? stamp.tier} size={30} />
      <Text style={styles.nudgeText} numberOfLines={1}>
        {words}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
  perf: { position: 'absolute', top: 3, left: 3, right: 3, bottom: 3, borderWidth: 2, borderStyle: 'dashed' },
  glyph: { fontFamily: fonts.fun, textAlign: 'center', paddingHorizontal: 4 },
  pinned: { gap: 10, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 14 },
  row: { flexDirection: 'row', gap: 10 },
  pin: { flex: 1, alignItems: 'center', gap: 6 },
  pinText: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 16, color: colors.soft, textAlign: 'center' },
  next: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.cardHigh, borderRadius: radii.md, padding: 10 },
  strong: { fontFamily: fonts.bold, color: colors.text, fontSize: 14 },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderStrong, paddingVertical: 6, paddingHorizontal: 10 },
  nudgeText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.text }
})
