import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useScreenSize } from '../lib/screenSize'
import { colors, fonts, radii } from '../lib/theme'
import type { TopFilm } from '../lib/types'
import { DrawnText, Poster, type IconName } from './ui'

export type PickKind = 'loved' | 'hated'

type Props = {
  loved: TopFilm[]
  hated: TopFilm[]
  // Draw all four slots, with empty ones to fill (edit mode). Without it only the chosen films show.
  slots?: boolean
  onPressSlot?: (kind: PickKind, index: number) => void
  onRemove?: (kind: PickKind, index: number) => void
  size?: 'sm' | 'md'
  disabled?: boolean
  // Picks you share with this person: ringed and marked "Both".
  highlightIds?: number[]
  // Inside a card, whose padding and border take room too ('sm' always counts on one).
  inCard?: boolean
}

export const LOVED_PICKS = 2
export const HATED_PICKS = 2
const GAP = 8
const GROUP_GAP = 18

const shortTitle = (title: string) => title.replace(/\s*\(\d{4}\)$/, '')

const KINDS: Record<PickKind, { label: string; icon: IconName; color: string; tint: string; one: string }> = {
  loved: { label: 'LOVE MOST', icon: 'heart', color: colors.lime, tint: 'rgba(255, 113, 91, 0.14)', one: 'one of the films you love most' },
  hated: { label: 'CAN’T STAND', icon: 'thumbs-down', color: colors.violet, tint: 'rgba(172, 155, 238, 0.16)', one: 'one of the films you can’t stand' }
}

// "Your picks": the two films you love most (coral) and the two you can't stand (lilac), side by side.
export function FilmPicksRow({ loved, hated, slots = false, onPressSlot, onRemove, size = 'md', disabled = false, highlightIds = [], inCard = false }: Props) {
  const { width } = useScreenSize()
  // Four posters and a gap between the groups, across whatever room the screen has (screens pad 20 each
  // side; cards add their own padding).
  const room = Math.min(width, 440) - (size === 'sm' ? 100 : inCard ? 74 : 40)
  const posterWidth = Math.max(48, Math.min(size === 'sm' ? 64 : 84, Math.floor((room - 2 * GAP - GROUP_GAP) / 4)))
  const shared = new Set(highlightIds)

  const group = (kind: PickKind, films: TopFilm[], max: number) => {
    const meta = KINDS[kind]
    const count = slots ? max : Math.min(films.length, max)
    return (
      <View style={styles.group}>
        <View style={styles.groupHead}>
          <Ionicons name={meta.icon} size={11} color={meta.color} />
          <Text style={[styles.groupLabel, { color: meta.color }]} maxFontSizeMultiplier={1.2}>{meta.label}</Text>
        </View>
        <View style={styles.posters}>
          {count === 0 && <Text style={[styles.none, { width: posterWidth * 2 + GAP }]}>Not picked yet</Text>}
          {Array.from({ length: count }, (_, index) => {
            const film = films[index]
            const both = Boolean(film && shared.has(film.id))
            const label = film
              ? `${shortTitle(film.title)}, ${meta.one.replace('you', both ? 'you both' : 'you')}`
              : `Add ${kind === 'loved' ? 'a film you love' : 'a film you can’t stand'}`
            return (
              <View key={film ? `${kind}-${film.id}` : `${kind}-empty-${index}`} style={[styles.slot, { width: posterWidth }]}>
                <Pressable
                  onPress={onPressSlot ? () => onPressSlot(kind, index) : undefined}
                  disabled={disabled || !onPressSlot}
                  accessibilityRole={onPressSlot ? 'button' : undefined}
                  accessibilityLabel={onPressSlot && film ? `${label}. Change` : label}
                  style={({ pressed }) => [styles.posterWrap, pressed && { opacity: 0.85 }]}
                >
                  {film ? (
                    <Poster film={{ ...film, origin_language: film.origin_language ?? undefined }} width={posterWidth} style={styles.poster} yearInset={12} />
                  ) : (
                    <View style={[styles.empty, size === 'sm' && styles.emptySmall, { width: posterWidth, borderColor: meta.color }]}>
                      <Ionicons name="add" size={22} color={meta.color} />
                    </View>
                  )}
                  <View style={[styles.badge, { backgroundColor: film ? meta.color : colors.cardHigh }]}>
                    <Ionicons name={meta.icon} size={11} color={film ? colors.onLime : meta.color} />
                  </View>
                  {both && <View pointerEvents="none" style={[styles.ring, { borderColor: meta.color }]} />}
                  {both && (
                    <View style={[styles.bothTag, { backgroundColor: meta.color }]}>
                      <DrawnText style={styles.bothText}>BOTH</DrawnText>
                    </View>
                  )}
                </Pressable>
                {film && onRemove && !disabled && (
                  <Pressable
                    onPress={() => onRemove(kind, index)}
                    hitSlop={8}
                    style={styles.remove}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${shortTitle(film.title)}`}
                  >
                    <Ionicons name="close" size={14} color={colors.onLime} />
                  </Pressable>
                )}
                <Text style={[styles.title, size === 'sm' && styles.titleSmall, both && styles.titleBoth]} numberOfLines={2} maxFontSizeMultiplier={1.2}>
                  {film ? shortTitle(film.title) : ' '}
                </Text>
              </View>
            )
          })}
        </View>
      </View>
    )
  }

  return (
    <View style={styles.row}>
      {group('loved', loved, LOVED_PICKS)}
      <View style={styles.divider} />
      {group('hated', hated, HATED_PICKS)}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  group: { gap: 10 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  groupLabel: { fontFamily: fonts.semi, fontSize: 10, letterSpacing: 1.3 },
  posters: { flexDirection: 'row', gap: GAP },
  divider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.border, marginHorizontal: (GROUP_GAP - 1) / 2, marginTop: 22 },
  none: { fontFamily: 'Inter_400Regular', fontSize: 12, color: colors.faint, paddingTop: 4 },
  slot: { gap: 6 },
  posterWrap: { borderRadius: radii.sm },
  ring: { position: 'absolute', top: -3, left: -3, right: -3, bottom: -3, borderWidth: 2, borderRadius: radii.sm + 3 },
  poster: { borderRadius: radii.sm, padding: 8 },
  empty: {
    aspectRatio: 1 / 1.45,
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.85
  },
  emptySmall: { borderWidth: 1 },
  badge: {
    position: 'absolute',
    left: -6,
    top: -6,
    borderWidth: 2,
    borderColor: colors.bg,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  bothTag: {
    position: 'absolute',
    bottom: -7,
    alignSelf: 'center',
    borderRadius: radii.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderWidth: 2,
    borderColor: colors.bg
  },
  bothText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.8, color: colors.onLime },
  // Inside the poster's corner, so it never covers the next poster's badge.
  remove: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center'
  },
  title: { fontFamily: fonts.bodyMedium, fontSize: 12, lineHeight: 15, color: colors.soft, marginTop: 2 },
  titleSmall: { fontSize: 10.5, lineHeight: 13 },
  titleBoth: { color: colors.text }
})
