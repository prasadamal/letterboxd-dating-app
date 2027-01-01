import Ionicons from '@expo/vector-icons/Ionicons'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii } from '../lib/theme'
import { creditLines, extraNote } from '../lib/credits'
import { crowdLine } from '../lib/matchScore'
import { outLabel } from '../lib/outDate'
import { SMALL_PHONE, useScreenSize } from '../lib/screenSize'
import type { FilmItem, Reaction } from '../lib/types'
import { Button, IconButton, Poster, type IconName } from './ui'
import { WatchlistButton } from './WatchlistButton'

// An answer stays chosen: screen readers say "selected" in the phone app and "pressed" on the web, where a button
// can't be "selected". (accessibilityState says nothing on the web: tests/screenReader.test.cjs.)
const chosen = (on: boolean) => (Platform.OS === 'web' ? { 'aria-pressed': on } : { 'aria-selected': on })

type Props = {
  film: FilmItem
  onRate?: (film: FilmItem, reaction: Reaction) => void
  // When set, the row is a picker (e.g. choosing your all-time favourite).
  onPick?: (film: FilmItem) => void
  pickLabel?: string
  // Shows a bookmark to save the film for later.
  showSave?: boolean
  editorial?: boolean
  // Shows a "watched it" button that logs the film in your diary.
  onLog?: (film: FilmItem) => void
}

const CHOICES: { reaction: Reaction; icon: IconName; label: string; color: string }[] = [
  { reaction: 'love', icon: 'heart', label: 'Liked it', color: colors.pink },
  { reaction: 'hate', icon: 'close', label: 'Didn’t like', color: colors.red },
  { reaction: 'meh', icon: 'remove', label: 'So-so', color: colors.gold },
  { reaction: 'skip', icon: 'eye-off', label: 'Not seen', color: colors.cyan }
]

export function FilmRow({ film, pickLabel = 'Pick', showSave = false, editorial = false, ...actions }: Props) {
  const small = useScreenSize().width < SMALL_PHONE
  // Nobody has seen a film that isn't out yet: it shows when it is, and can only be saved for later.
  const { onRate, onPick, onLog }: Pick<Props, 'onRate' | 'onPick' | 'onLog'> = film.upcoming ? {} : actions
  const meta = [film.genres?.[0], film.origin_language].filter(Boolean).join(' · ')
  // Without a date the year is only when it was announced for.
  const year = film.upcoming && !film.upcoming.on ? null : film.year
  const makers = creditLines(film.credits)
  const note = extraNote(film.matchNote, film.credits)
  if (editorial) {
    const labels: Record<Reaction, string> = { love: 'Liked it', hate: 'Didn’t like', meh: 'So-so', skip: 'Not seen' }
    const crowd = film.upcoming ? null : crowdLine(film.votes, film.likedPercent)
    return (
      <View style={editorialStyles.card} testID="explore-editorial-tile">
        <View style={editorialStyles.header}>
          <Poster film={film} width={72} height={100} variant="thumb" />
          <View style={editorialStyles.info}>
            <Text numberOfLines={2} style={editorialStyles.title}>{film.title}</Text>
            <Text style={editorialStyles.meta}>{[year, meta].filter(Boolean).join(' · ')}</Text>
            {makers.map((line) => <Text key={line} numberOfLines={2} style={editorialStyles.meta}>{line}</Text>)}
            {note ? <Text numberOfLines={2} style={editorialStyles.meta}>{note}</Text> : null}
            {film.upcoming ? (
              <View style={styles.out}>
                <Ionicons name="calendar-outline" size={14} color="#782B46" />
                <Text style={[editorialStyles.meta, editorialStyles.out]}>{outLabel(film.upcoming)}</Text>
              </View>
            ) : null}
            {crowd?.kind === 'none' ? <Text style={editorialStyles.meta}>No ratings yet</Text> : null}
            {crowd?.kind === 'few' ? <Text style={editorialStyles.meta}>{crowd.votes} {crowd.votes === 1 ? 'rating' : 'ratings'} so far</Text> : null}
            {crowd && crowd.kind !== 'none' && crowd.kind !== 'few' ? <Text style={editorialStyles.meta}>{crowd.percent}% liked</Text> : null}
          </View>
          <View style={[editorialStyles.side, small && { flexDirection: 'column' }]}>
            {onLog ? (
              <IconButton icon="create-outline" size={34} color={colors.text} background={colors.card} border={colors.border} accessibilityLabel={`Review ${film.title}: log it in your diary`} onPress={() => onLog(film)} />
            ) : null}
            {showSave ? <WatchlistButton filmId={film.id} title={film.title} /> : null}
          </View>
        </View>
        {onRate ? <View style={editorialStyles.reactions}>
          {[CHOICES[0], CHOICES[1], CHOICES[3], CHOICES[2]].map(({ reaction, icon, label }, i) => {
            const active = film.myRating === reaction
            return (
              <Pressable
                key={reaction}
                accessibilityRole="button"
                accessibilityLabel={label + ': ' + film.title}
                {...chosen(active)}
                onPress={() => { haptic.select(); onRate(film, reaction) }}
                style={({ pressed }) => [editorialStyles.reaction, i > 0 && editorialStyles.separator, active && editorialStyles.active, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name={icon} size={17} color={active ? '#782B46' : '#584C4A'} />
                <Text style={[editorialStyles.label, active && editorialStyles.activeLabel]}>{labels[reaction]}</Text>
              </Pressable>
            )
          })}
        </View> : null}
      </View>
    )
  }
  return (
    <View style={styles.row}>
      {film.rank ? <Text style={[styles.rank, film.rank <= 3 && styles.rankTop]}>{film.rank}</Text> : null}
      <Poster film={film} width={52} height={72} variant="thumb" />
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>
          {film.title} <Text style={styles.year}>{year}</Text>
        </Text>
        {!!meta && <Text style={styles.meta}>{meta}</Text>}
        {makers.map((line) => (
          <Text key={line} style={styles.meta} numberOfLines={2}>
            {line}
          </Text>
        ))}
        {!!note && (
          <Text style={styles.matchNote} numberOfLines={1}>
            {note}
          </Text>
        )}
        {film.upcoming ? (
          <View style={styles.out}>
            <Ionicons name="calendar-outline" size={13} color={colors.lime} />
            <Text style={[styles.matchNote, { flexShrink: 1 }]}>{outLabel(film.upcoming)}</Text>
          </View>
        ) : null}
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
                  {...chosen(active)}
                >
                  <Ionicons name={icon} size={16} color={active ? colors.onLime : colors.muted} />
                </Pressable>
              )
            })}
          </View>
        )}
      </View>
      {onPick && <Button title={pickLabel} size="sm" accessibilityLabel={`${pickLabel}: ${film.title}`} onPress={() => onPick(film)} />}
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
  out: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  choices: { flexDirection: 'row', gap: 8, marginTop: 6 },
  choice: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' }
})

const editorialStyles = StyleSheet.create({
  card: { backgroundColor: '#FFFCF8', borderColor: '#E1D7CE', borderWidth: 1, borderRadius: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  info: { flex: 1, gap: 6 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: Platform.select({ ios: 'Georgia', default: 'serif' }), color: '#272021', fontSize: 24, lineHeight: 29 },
  meta: { fontFamily: fonts.medium, color: '#675B55', fontSize: 12, lineHeight: 17 },
  out: { fontFamily: fonts.bold, color: '#782B46', flexShrink: 1 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: '#E1D7CE', padding: 4 },
  reaction: { flex: 1, minWidth: 56, minHeight: 48, paddingVertical: 5, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', gap: 3, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  separator: { borderLeftWidth: 1, borderLeftColor: '#E1D7CE' },
  active: { backgroundColor: '#F5E5E9', borderBottomColor: '#782B46' },
  label: { fontFamily: fonts.semi, color: '#584C4A', fontSize: 11, textAlign: 'center' },
  activeLabel: { color: '#782B46', fontFamily: fonts.bold },
})
