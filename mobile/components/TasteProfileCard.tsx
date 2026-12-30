import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { useState, type ReactNode } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { colors, fonts, radii, type } from '../lib/theme'
import { scoreKnown } from '../lib/matchScore'
import { SMALL_PHONE, useScreenSize } from '../lib/screenSize'
import type { DatingProfile } from '../lib/types'
import { Avatar, DrawnText, FavouritesChip, LevelBadge, MatchPill, PersonalityBadge, Tag } from './ui'
import { FilmPicksRow } from './FilmPicksRow'
import { WhyYouMatch } from './WhyYouMatch'
import { HotTakeBadge } from './HotTakesCard'

type Props = {
  profile: Pick<
    DatingProfile,
    | 'name'
    | 'age'
    | 'country'
    | 'city'
    | 'bio'
    | 'avatar_url'
    | 'photo_url'
    | 'score'
    | 'scored'
    | 'sharedCount'
    | 'sharedLoved'
    | 'sharedHated'
    | 'favorite'
    | 'topFilms'
    | 'hatedFilms'
    | 'sharedTopIds'
    | 'sharedTopCount'
    | 'sharedBottomIds'
    | 'sharedPickCount'
    | 'reasons'
    | 'prompts'
    | 'personality'
    | 'hotTake'
    | 'verification_status'
    | 'wildcard'
  >
  compact?: boolean
  // Deck buttons, drawn on the photo's bottom edge so they never cover the details.
  actions?: ReactNode
}

const FAVORITE_NOTE = {
  same: { text: 'You love it most too!', tone: 'lime' as const },
  you_liked: { text: 'You liked it too', tone: 'green' as const },
  you_disliked: { text: "You didn't like it", tone: 'red' as const },
  not_rated: null
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name

function placeOf(profile: Props['profile']) {
  return [profile.city, profile.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ')
}

function FilmTags({ titles, tone, max }: { titles: string[]; tone: 'pink' | 'red'; max: number }) {
  const shown = titles.slice(0, max)
  const more = titles.length - shown.length
  return (
    <View style={styles.tags}>
      {shown.map((title) => (
        <Tag key={title} label={title} tone={tone} icon={tone === 'pink' ? 'heart' : 'close'} />
      ))}
      {more > 0 && <Text style={styles.more}>+{more} more</Text>}
    </View>
  )
}

// Why you two match: shared picks and the reasons first, then their picks, films in common, then their
// own words.
function TasteDetails({ profile, compact, actions }: Props) {
  const loved = profile.sharedLoved || []
  const hated = profile.sharedHated || []
  const common = profile.sharedCount ?? loved.length + hated.length
  const note = profile.favorite ? FAVORITE_NOTE[profile.favorite.relation] : null
  const max = compact ? 2 : 6
  const sharedIds = [...(profile.sharedTopIds || []), ...(profile.sharedBottomIds || [])]
  const sharedTop = profile.sharedPickCount ?? profile.sharedTopCount ?? sharedIds.length
  const hasPicks = Boolean(profile.topFilms?.length || profile.hatedFilms?.length)
  return (
    <View style={[styles.details, compact && styles.detailsCompact, Boolean(actions) && { paddingTop: 52 }]}>
      {compact && sharedTop > 0 && <FavouritesChip count={sharedTop} />}
      {/* The strongest reason is already on the photo. */}
      {!compact && <WhyYouMatch reasons={(profile.reasons || []).slice(1)} max={3} />}
      {!compact && hasPicks && (
        <View style={styles.favorite}>
          <View style={styles.favoriteHead}>
            <Text style={styles.favoriteLabel}>{`${firstName(profile.name).toUpperCase()}'S PICKS`}</Text>
            {sharedTop > 0 && <Text style={styles.favoriteBoth}>{sharedTop >= 4 ? 'all four shared' : `${sharedTop} shared`}</Text>}
          </View>
          <FilmPicksRow loved={profile.topFilms || []} hated={profile.hatedFilms || []} size="sm" highlightIds={sharedIds} />
          {note && profile.favorite?.relation !== 'same' && (
            <Tag label={`The film they love most: ${note.text.charAt(0).toLowerCase()}${note.text.slice(1)}`} tone={note.tone} />
          )}
        </View>
      )}
      <Text style={type.label}>{common ? `${common} ${common === 1 ? 'film' : 'films'} in common` : 'No films in common yet'}</Text>
      {loved.length > 0 && <FilmTags titles={loved} tone="pink" max={max} />}
      {hated.length > 0 && <FilmTags titles={hated} tone="red" max={compact ? 1 : 4} />}
      {profile.favorite && (compact || !hasPicks) && (
        <View style={styles.favorite}>
          <Text style={styles.favoriteLabel}>ALL-TIME FAVOURITE</Text>
          <Text style={styles.favoriteTitle} numberOfLines={2}>
            {profile.favorite.title}
          </Text>
          {note && <Tag label={note.text} tone={note.tone} />}
        </View>
      )}
      {!compact &&
        (profile.prompts || []).map((prompt) => (
          <View key={prompt.key} style={styles.prompt}>
            <Text style={styles.promptQuestion}>{prompt.question}</Text>
            <Text style={styles.promptAnswer}>{prompt.answer}</Text>
          </View>
        ))}
      {!compact && !!profile.bio && <Text style={styles.bio}>“{profile.bio}”</Text>}
      {!compact && !loved.length && !hated.length && (
        <Text style={type.small}>Keep playing the daily films. Films you both rated show up here.</Text>
      )}
    </View>
  )
}

export function TasteProfileCard({ profile, compact = false, actions }: Props) {
  const { width, height } = useScreenSize()
  const place = placeOf(profile)

  if (compact) {
    // Beside a long name there is no room for it on a small phone: it goes to the badges.
    const small = width < SMALL_PHONE
    const match = <MatchPill score={scoreKnown(profile) ? profile.score : null} size="sm" />
    return (
      <View style={styles.compact}>
        <View style={styles.compactHead}>
          <Avatar uri={profile.photo_url} name={profile.name} size={56} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={type.h3} numberOfLines={3}>
              {profile.name}
              {profile.age ? `, ${profile.age}` : ''}
            </Text>
            {!!place && <Text style={type.small}>{place}</Text>}
          </View>
          {small ? null : match}
        </View>
        <View style={styles.badges}>
          {small ? match : null}
          <PersonalityBadge personality={profile.personality} size="sm" />
          <LevelBadge level={profile.personality?.level} size="sm" />
          <HotTakeBadge badge={profile.hotTake} />
        </View>
        <TasteDetails profile={profile} compact />
      </View>
    )
  }

  const photoHeight = Math.round(Math.max(340, height * 0.56))
  return (
    <View style={styles.card}>
      <View style={{ height: photoHeight, zIndex: 2 }}>
        <PhotoFill uri={profile.photo_url} name={profile.name} />
        <LinearGradient colors={['rgba(23,21,29,0)', 'rgba(23,21,29,0.25)', 'rgba(23,21,29,0.92)']} locations={[0.35, 0.6, 1]} style={StyleSheet.absoluteFill} />
        <View style={styles.topRow}>
          <View style={styles.topLeft}>
            <MatchPill score={scoreKnown(profile) ? profile.score : null} size="lg" />
            <FavouritesChip count={profile.sharedPickCount ?? profile.sharedTopCount ?? profile.sharedTopIds?.length ?? 0} onPhoto />
          </View>
          {profile.verification_status === 'verified' && (
            <View style={styles.verified}>
              <Ionicons name="checkmark-circle" size={16} color={colors.cyan} />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          )}
        </View>
        <View style={[styles.photoText, Boolean(actions) && { bottom: 50 }]}>
          <View style={styles.badges}>
            {profile.wildcard && <Tag label="Wildcard: a different taste" tone="violet" icon="shuffle" />}
            <PersonalityBadge personality={profile.personality} />
            <LevelBadge level={profile.personality?.level} />
            <HotTakeBadge badge={profile.hotTake} onPhoto />
          </View>
          <Text style={styles.name} numberOfLines={1}>
            {profile.name}
            {profile.age ? <Text style={styles.age}>  {profile.age}</Text> : null}
          </Text>
          {!!place && (
            <View style={styles.placeRow}>
              <Ionicons name="location-sharp" size={14} color="rgba(255,255,255,0.85)" />
              <Text style={styles.place}>{place}</Text>
            </View>
          )}
          {!!profile.reasons?.[0] && (
            <View style={styles.topReason} accessibilityLabel={`Why you match: ${profile.reasons[0]}`}>
              <Ionicons name="sparkles" size={14} color={colors.onLime} />
              <Text style={styles.topReasonText} numberOfLines={2}>
                {profile.reasons[0]}
              </Text>
            </View>
          )}
        </View>
        {actions && <View style={styles.actions}>{actions}</View>}
      </View>
      <TasteDetails profile={profile} actions={actions} />
    </View>
  )
}

// Full-bleed photo, or a big gradient monogram when there is none, while it loads, or when it fails to.
function PhotoFill({ uri, name }: { uri?: string | null; name: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  return (
    <LinearGradient colors={['#AC9BEE', '#FF715B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.monogram]}>
      <DrawnText style={styles.monogramText}>{name.charAt(0).toUpperCase()}</DrawnText>
      {uri && failed !== uri ? (
        <Image source={{ uri }} onError={() => setFailed(uri)} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={`${name}'s photo`} />
      ) : null}
    </LinearGradient>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  topRow: { position: 'absolute', top: 16, left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  topLeft: { gap: 8, alignItems: 'flex-start' },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(23,21,29,0.6)', borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5 },
  verifiedText: { fontFamily: fonts.semi, color: colors.text, fontSize: 12 },
  photoText: { position: 'absolute', left: 18, right: 18, bottom: 18, gap: 8 },
  name: { fontFamily: fonts.display, color: '#fff', fontSize: 38, lineHeight: 42, letterSpacing: -1.2 },
  age: { fontFamily: fonts.medium, color: 'rgba(255,255,255,0.9)', fontSize: 30 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -4 },
  place: { color: 'rgba(255,255,255,0.88)', fontSize: 15 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  topReason: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: colors.lime, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 7 },
  topReasonText: { flexShrink: 1, fontFamily: fonts.semi, color: colors.onLime, fontSize: 13, lineHeight: 17 },
  monogram: { alignItems: 'center', justifyContent: 'center' },
  actions: { position: 'absolute', left: 0, right: 0, bottom: -34, flexDirection: 'row', justifyContent: 'center', gap: 36, zIndex: 10, elevation: 10 },
  monogramText: { fontFamily: fonts.display, color: 'rgba(23,21,29,0.82)', fontSize: 140 },
  details: { padding: 18, gap: 12 },
  detailsCompact: { padding: 0, gap: 8 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  more: { color: colors.muted, fontSize: 12 },
  favorite: { backgroundColor: colors.cardHigh, borderRadius: radii.md, padding: 14, gap: 10 },
  favoriteLabel: { fontFamily: fonts.semi, color: colors.pink, fontSize: 11, letterSpacing: 1.4 },
  favoriteHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  favoriteBoth: { fontFamily: fonts.semi, color: colors.lime, fontSize: 12 },
  favoriteTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 18 },
  prompt: { backgroundColor: colors.cardHigh, borderRadius: radii.md, padding: 16, gap: 6 },
  promptQuestion: { fontFamily: fonts.semi, color: colors.lime, fontSize: 13 },
  promptAnswer: { fontFamily: fonts.display, color: colors.text, fontSize: 22, lineHeight: 26, letterSpacing: -0.4 },
  bio: { color: colors.soft, fontSize: 15, lineHeight: 22, fontStyle: 'italic' },
  compact: { gap: 10 },
  compactHead: { flexDirection: 'row', alignItems: 'center', gap: 12 }
})
