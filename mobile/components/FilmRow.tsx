import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii } from '../lib/theme'
import { crowdLine } from '../lib/matchScore'
import type { FilmItem, Reaction } from '../lib/types'
import { Button, IconButton, Poster, type IconName } from './ui'
import { WatchlistButton } from './WatchlistButton'

type Props = {
  film: FilmItem
  onRate?: (film: FilmItem, reaction: Reaction) => void
  // When set, the row is a picker (e.g. choosing your all-time favourite).
  onPick?: (film: FilmItem) => void
  pickLabel?: string
  // Shows a bookmark to save the film for later.
  showSave?: boolean
  // Shows a "watched it" button that logs the film in your diary.
  onLog?: (film: FilmItem) => void
}

const CHOICES: { reaction: Reaction; icon: IconName; label: string; color: string }[] = [
  { reaction: 'love', icon: 'heart', label: 'Liked it', color: colors.pink },
  { reaction: 'hate', icon: 'close', label: "Didn't like it", color: colors.red },
  { reaction: 'meh', icon: 'remove', label: 'Seen it, so-so', color: colors.gold },
  { reaction: 'skip', icon: 'eye-off', label: "Haven't seen it", color: colors.cyan }
]

export function FilmRow({ film, onRate, onPick, pickLabel = 'Pick', showSave = false, onLog }: Props) {
  const meta = [film.genres?.[0], film.origin_language].filter(Boolean).join(' · ')
  return (
    <View style={styles.row}>
      {film.rank ? <Text style={[styles.rank, film.rank <= 3 && styles.rankTop]}>{film.rank}</Text> : null}
      <Poster film={film} width={52} height={72} variant="thumb" />
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>
          {film.title} <Text style={styles.year}>{film.year}</Text>
        </Text>
        {!!meta && <Text style={styles.meta}>{meta}</Text>}
        {!!film.matchNote && (
          <Text style={styles.matchNote} numberOfLines={1}>
            {film.matchNote}
          </Text>
        )}
        {(() => {
          // A few ratings say little (one vote reads as 100%), so until there are enough the count is shown.
          const crowd = crowdLine(film.votes, film.likedPercent)
          if (!crowd) return null
          if (crowd.kind === 'none') return <Text style={styles.first}>No ratings yet. Be the first</Text>
          if (crowd.kind === 'few') return <Text style={styles.first}>{crowd.votes} {crowd.votes === 1 ? 'rating' : 'ratings'} so far</Text>
          return (
            <View style={styles.crowd}>
              <View style={styles.crowdTrack}>
                <View style={[styles.crowdFill, { width: `${crowd.percent}%` }]} />
              </View>
              <Text style={styles.crowdText}>{crowd.percent}% liked</Text>
            </View>
          )
        })()}
        {onRate && (
          <View style={styles.choices}>
            {CHOICES.map(({ reaction, icon, label, color }) => {
              const active = film.myRating === reaction
              return (
                <Pressable
                  key={reaction}
                  onPress={() => {
                    haptic.select()
                    onRate(film, reaction)
                  }}
                  hitSlop={4}
                  style={[styles.choice, active && { backgroundColor: color, borderColor: color }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${label}: ${film.title}`}
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons name={icon} size={16} color={active ? colors.onLime : colors.muted} />
                </Pressable>
              )
            })}
          </View>
        )}
      </View>
      {onPick && <Button title={pickLabel} size="sm" onPress={() => onPick(film)} />}
      {onLog && !onPick && (
        <IconButton icon="checkmark-done" size={34} color={colors.lime} background={colors.card} border={colors.border} accessibilityLabel={`Watched ${film.title}: log it in your diary`} onPress={() => onLog(film)} />
      )}
      {showSave && !onPick && <WatchlistButton filmId={film.id} title={film.title} />}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 12 },
  rank: { fontFamily: fonts.display, color: colors.faint, fontSize: 22, minWidth: 30, textAlign: 'center', letterSpacing: -1 },
  rankTop: { color: colors.lime },
  matchNote: { color: colors.lime, fontSize: 12, fontFamily: fonts.semi },
  info: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.bold, color: colors.text, fontSize: 16, lineHeight: 20 },
  year: { fontFamily: fonts.medium, color: colors.faint, fontSize: 14 },
  meta: { color: colors.muted, fontSize: 12 },
  crowd: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  crowdTrack: { flex: 1, maxWidth: 120, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  crowdFill: { height: 5, borderRadius: 3, backgroundColor: colors.lime },
  crowdText: { fontFamily: fonts.semi, color: colors.soft, fontSize: 12 },
  first: { color: colors.faint, fontSize: 12, fontStyle: 'italic' },
  choices: { flexDirection: 'row', gap: 8, marginTop: 6 },
  choice: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' }
})
