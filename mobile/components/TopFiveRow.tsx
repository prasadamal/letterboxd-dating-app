import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { colors, fonts, radii } from '../lib/theme'
import type { TopFilm } from '../lib/types'
import { Poster } from './ui'

type Props = {
  films: TopFilm[]
  // Draw five slots, with empty ones to fill (edit mode). Without it only the chosen films show.
  slots?: boolean
  onPressSlot?: (index: number) => void
  onRemove?: (index: number) => void
  size?: 'sm' | 'md'
  disabled?: boolean
  // Films that are in both Top Fives: ringed in coral and marked "Both".
  highlightIds?: number[]
}

export const TOP_FIVE = 5
const GAP = 8

const shortTitle = (title: string) => title.replace(/\s*\(\d{4}\)$/, '')

// "Your Top Five": five posters in a row, number one first.
export function TopFiveRow({ films, slots = false, onPressSlot, onRemove, size = 'md', disabled = false, highlightIds = [] }: Props) {
  const { width } = useWindowDimensions()
  // Five posters across whatever room the screen has (screens pad 20 each side; cards add their own padding).
  const room = Math.min(width, 440) - (size === 'sm' ? 112 : 40)
  const posterWidth = Math.max(44, Math.min(size === 'sm' ? 60 : 78, Math.floor((room - (TOP_FIVE - 1) * GAP) / TOP_FIVE)))
  const count = slots ? TOP_FIVE : Math.min(films.length, TOP_FIVE)
  const shared = new Set(highlightIds)
  return (
    <View style={styles.row}>
      {Array.from({ length: count }, (_, index) => {
        const film = films[index]
        const both = Boolean(film && shared.has(film.id))
        const label = film ? `${index + 1}. ${shortTitle(film.title)}${both ? ', in both your Top Fives' : ''}` : `Add film number ${index + 1}`
        return (
          <View key={film ? `${film.id}-${index}` : `empty-${index}`} style={[styles.slot, { width: posterWidth }]}>
            <Pressable
              onPress={onPressSlot ? () => onPressSlot(index) : undefined}
              disabled={disabled || !onPressSlot}
              accessibilityRole={onPressSlot ? 'button' : undefined}
              accessibilityLabel={onPressSlot && film ? `${label}. Change` : label}
              style={({ pressed }) => [styles.posterWrap, pressed && { opacity: 0.85 }]}
            >
              {film ? (
                <Poster film={{ ...film, origin_language: film.origin_language ?? undefined }} width={posterWidth} style={styles.poster} yearInset={12} />
              ) : (
                <View style={[styles.empty, size === 'sm' && styles.emptySmall, { width: posterWidth }]}>
                  <Ionicons name="add" size={22} color={colors.muted} />
                </View>
              )}
              <View style={[styles.rank, index === 0 && styles.rankFirst]}>
                <Text style={[styles.rankText, index === 0 && styles.rankTextFirst]}>{index + 1}</Text>
              </View>
              {both && <View pointerEvents="none" style={styles.ring} />}
              {both && (
                <View style={styles.bothTag}>
                  <Text style={styles.bothText}>BOTH</Text>
                </View>
              )}
            </Pressable>
            {film && onRemove && !disabled && (
              <Pressable
                onPress={() => onRemove(index)}
                hitSlop={8}
                style={styles.remove}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${shortTitle(film.title)} from your Top Five`}
              >
                <Ionicons name="close" size={14} color={colors.onLime} />
              </Pressable>
            )}
            <Text style={[styles.title, size === 'sm' && styles.titleSmall, both && styles.titleBoth]} numberOfLines={2}>
              {film ? shortTitle(film.title) : ' '}
            </Text>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: GAP },
  slot: { gap: 6 },
  posterWrap: { borderRadius: radii.sm },
  ring: { position: 'absolute', top: -3, left: -3, right: -3, bottom: -3, borderWidth: 2, borderColor: colors.lime, borderRadius: radii.sm + 3 },
  poster: { borderRadius: radii.sm, padding: 8 },
  empty: {
    aspectRatio: 1 / 1.45,
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptySmall: { borderWidth: 1 },
  rank: {
    position: 'absolute',
    left: -6,
    top: -6,
    borderWidth: 2,
    borderColor: colors.bg,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.cardHigh,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5
  },
  rankFirst: { backgroundColor: colors.lime },
  rankText: { fontFamily: fonts.bold, fontSize: 12, color: colors.text },
  rankTextFirst: { color: colors.onLime },
  bothTag: {
    position: 'absolute',
    bottom: -7,
    alignSelf: 'center',
    backgroundColor: colors.lime,
    borderRadius: radii.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderWidth: 2,
    borderColor: colors.bg
  },
  bothText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.8, color: colors.onLime },
  remove: {
    position: 'absolute',
    right: -6,
    top: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 15, color: colors.soft, marginTop: 2 },
  titleSmall: { fontSize: 11, lineHeight: 14 },
  titleBoth: { color: colors.text }
})
