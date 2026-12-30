import { LinearGradient } from 'expo-linear-gradient'
import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { finishOf } from '../../lib/filmLevel'
import type { LevelBadgeData, Personality, PersonalityBadgeData } from '../../lib/types'
import { colors, fonts, radii, type } from '../../lib/theme'

// The silver, gold, platinum or rainbow edge a film level gives a badge or a card; without one, just what is inside.
function Finish({ finish, width, radius, children }: { finish?: string | null; width: number; radius: number; children: ReactNode }) {
  const edge = finishOf(finish)
  if (!edge) return <>{children}</>
  return (
    <LinearGradient colors={edge} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[{ padding: width, borderRadius: radius }, width < 3 && styles.edgeSmall]}>
      {children}
    </LinearGradient>
  )
}

// "🎓 Film Buff": the film level, next to the personality.
export function LevelBadge({ level, size = 'md' }: { level?: LevelBadgeData | null; size?: 'sm' | 'md' }) {
  if (!level) return null
  return (
    <View style={[styles.level, size === 'sm' && styles.badgeSm]} accessible accessibilityLabel={`Film level: ${level.name}`}>
      <Text style={[styles.badgeText, size === 'sm' && styles.badgeTextSm]} numberOfLines={1}>
        {level.emoji} {level.name}
      </Text>
    </View>
  )
}

// Small gradient pill: "🪔 Desi Cinephile", with the edge of their film level.
export function PersonalityBadge({ personality, size = 'md' }: { personality?: PersonalityBadgeData | null; size?: 'sm' | 'md' }) {
  if (!personality) return null
  return (
    <Finish finish={personality.level?.finish} width={2} radius={radii.pill}>
      <LinearGradient
        colors={personality.colors as [string, string]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.badge, size === 'sm' && styles.badgeSm]}
      >
        <Text style={[styles.badgeText, size === 'sm' && styles.badgeTextSm]} numberOfLines={1}>
          {personality.emoji} {personality.name}
        </Text>
      </LinearGradient>
    </Finish>
  )
}

const FAVOURITE_LABELS: Record<string, string> = { decade: 'Favourite decade', gem: 'Rarest favourite', star: 'Favourite actor', director: 'Favourite director' }
// The film level says it (the chip is for app versions without levels).
const LEVEL_CHIP = 'Film buff 🎓'

// The full personality reveal: big emoji, name, tagline and trait chips; with a film level also its name, its edge and
// the favourites it opened.
export function PersonalityCard({ personality, level, favourites = [] }: { personality: Personality; level?: LevelBadgeData | null; favourites?: { key: string; value: string }[] }) {
  if (!personality.ready) {
    const rated = personality.progress?.rated ?? 0
    const needed = personality.progress?.needed ?? 8
    return (
      <View style={styles.locked}>
        <Text style={styles.lockedEmoji}>🔮</Text>
        <Text style={type.h3}>Your film personality</Text>
        <Text style={[type.small, { textAlign: 'center' }]}>
          Like or pass {Math.max(0, needed - rated)} more {needed - rated === 1 ? 'film' : 'films'} to reveal it.
        </Text>
        <View style={styles.dots}>
          {Array.from({ length: needed }, (_, i) => (
            <View key={i} style={[styles.dot, i < rated && styles.dotOn]} />
          ))}
        </View>
      </View>
    )
  }
  const traits = level ? personality.traits.filter((t) => t !== LEVEL_CHIP) : personality.traits
  const known = favourites.filter((f) => FAVOURITE_LABELS[f.key])
  const edged = Boolean(finishOf(level?.finish))
  return (
    <Finish finish={level?.finish} width={4} radius={radii.xl}>
      <LinearGradient colors={personality.colors as [string, string]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.card, edged && { borderRadius: radii.xl - 4 }]}>
        <View style={styles.top}>
          <Text style={styles.kicker}>MY FILM PERSONALITY</Text>
          {level ? (
            <View style={styles.trait}>
              <Text style={styles.traitText}>
                {level.emoji} {level.name}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.emoji}>{personality.emoji}</Text>
        <Text style={styles.name}>{personality.name}</Text>
        <Text style={styles.tagline}>{personality.tagline}</Text>
        {traits.length > 0 && (
          <View style={styles.traits}>
            {traits.map((trait) => (
              <View key={trait} style={styles.trait}>
                <Text style={styles.traitText}>{trait}</Text>
              </View>
            ))}
          </View>
        )}
        {known.length > 0 && (
          <View style={styles.favourites}>
            {known.map((f) => (
              <View key={f.key} style={styles.favourite} accessible accessibilityLabel={`${FAVOURITE_LABELS[f.key]}: ${f.value}`}>
                <Text style={styles.favouriteLabel}>{FAVOURITE_LABELS[f.key]}</Text>
                <Text style={styles.favouriteValue}>{f.value}</Text>
              </View>
            ))}
          </View>
        )}
      </LinearGradient>
    </Finish>
  )
}

const styles = StyleSheet.create({
  badge: { borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start', maxWidth: '100%' },
  badgeSm: { paddingHorizontal: 9, paddingVertical: 4 },
  badgeText: { fontFamily: fonts.bold, color: '#fff', fontSize: 13 },
  badgeTextSm: { fontSize: 11 },
  edgeSmall: { alignSelf: 'flex-start', maxWidth: '100%' },
  level: { borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: 'rgba(23,21,29,0.72)', borderWidth: 1, borderColor: 'rgba(247,235,221,0.35)' },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  favourites: { marginTop: 12, paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.25)' },
  favourite: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },
  favouriteLabel: { fontFamily: fonts.body, color: 'rgba(255,255,255,0.85)', fontSize: 14, lineHeight: 20 },
  favouriteValue: { flexShrink: 1, fontFamily: fonts.bold, color: '#fff', fontSize: 15, lineHeight: 20 },
  card: { borderRadius: radii.xl, padding: 22, gap: 6, overflow: 'hidden' },
  kicker: { fontFamily: fonts.semi, color: 'rgba(255,255,255,0.75)', fontSize: 11, letterSpacing: 2 },
  emoji: { fontSize: 54, marginTop: 6 },
  name: { fontFamily: fonts.display, color: '#fff', fontSize: 32, lineHeight: 34, letterSpacing: -1 },
  tagline: { color: 'rgba(255,255,255,0.9)', fontSize: 15, lineHeight: 21 },
  traits: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  trait: { backgroundColor: 'rgba(0,0,0,0.22)', borderRadius: radii.pill, paddingHorizontal: 11, paddingVertical: 5 },
  traitText: { fontFamily: fonts.semi, color: '#fff', fontSize: 12 },
  locked: { backgroundColor: colors.card, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', padding: 22, alignItems: 'center', gap: 6 },
  lockedEmoji: { fontSize: 40 },
  dots: { flexDirection: 'row', gap: 6, marginTop: 6 },
  dot: { width: 18, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)' },
  dotOn: { backgroundColor: colors.lime }
})
