import { StyleSheet, Text, View } from 'react-native'
import type { HotTakeBadgeData, HotTakes } from '../lib/types'
import { colors, fonts, radii, type } from '../lib/theme'
import { Card } from './ui'

/** "🔥 Contrarian · 7 hot takes": shown on dating cards (the films themselves stay private). */
export function HotTakeBadge({ badge, onPhoto = false }: { badge?: HotTakeBadgeData | null; onPhoto?: boolean }) {
  if (!badge) return null
  return (
    <View style={[styles.badge, onPhoto && styles.badgeOnPhoto]} accessibilityLabel={`${badge.name}: ${badge.count} hot takes`}>
      <Text style={styles.badgeText} numberOfLines={1}>
        {badge.emoji} {badge.name} · {badge.count} hot {badge.count === 1 ? 'take' : 'takes'}
      </Text>
    </View>
  )
}

const takeLine = (take: HotTakes['takes'][number]) =>
  take.rating === 'hate'
    ? `You didn’t like ${take.title}${take.crowdPercent != null ? ` · ${take.crowdPercent}% liked it` : ' · most people love it'}`
    : `You loved ${take.title}${take.crowdPercent != null ? ` · ${take.crowdPercent}% didn’t` : ' · most people didn’t'}`

/** Your own hot takes on your profile: the badge and the boldest films. */
export function HotTakesCard({ hotTakes }: { hotTakes?: HotTakes | null }) {
  if (!hotTakes) return null
  if (!hotTakes.count) {
    return (
      <Card style={{ gap: 6 }}>
        <Text style={type.h3}>🌶️ No hot takes yet</Text>
        <Text style={type.small}>Disagree with most people on a film and it shows up here, with a badge on your card.</Text>
      </Card>
    )
  }
  return (
    <Card style={{ gap: 10 }}>
      <HotTakeBadge badge={hotTakes.badge} />
      {hotTakes.takes.map((take) => (
        <Text key={take.movieId} style={styles.take}>
          {takeLine(take)}
        </Text>
      ))}
      <Text style={type.small}>Others see only your badge, not these films.</Text>
    </Card>
  )
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', backgroundColor: colors.cardHigh, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.orange, paddingHorizontal: 12, paddingVertical: 6 },
  badgeOnPhoto: { backgroundColor: 'rgba(23,21,29,0.6)' },
  badgeText: { fontFamily: fonts.semi, color: colors.text, fontSize: 13 },
  take: { color: colors.text, fontSize: 15, lineHeight: 21 }
})
