import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { FilmPicksRow } from '../../components/FilmPicksRow'
import { PinnedStamps } from '../../components/Stamps'
import { ReactionPill } from '../../components/ReactionPill'
import { ReportSheet } from '../../components/ReportSheet'
import { WatchlistButton } from '../../components/WatchlistButton'
import { WhyYouMatch } from '../../components/WhyYouMatch'
import { Avatar, Button, Card, FavouritesChip, LevelBadge, PersonalityBadge, Poster, SectionTitle, Tag } from '../../components/ui'
import { apiFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { colors, fonts, radii, type } from '../../lib/theme'
import { scoreKnown } from '../../lib/matchScore'
import type { CompareLead, Reaction, TasteComparison } from '../../lib/types'

/** Why a film is suggested. "Hasn't seen it" is said only when that person said so: a film they never answered may be an old favourite. */
function nextWatchNote({ forWhom, mine, theirs }: { forWhom: 'both' | 'you' | 'them'; mine: Reaction | null; theirs: Reaction | null }, name: string) {
  if (forWhom === 'both') return 'A possible next watch for you both.'
  if (forWhom === 'you') return `${name} loved it and you haven’t ${mine === 'skip' ? 'seen it' : 'rated it yet'}.`
  return `You loved it and ${name} hasn’t ${theirs === 'skip' ? 'seen it' : 'rated it yet'}.`
}

const RELATION = {
  same: { text: 'You love it most too!', tone: 'lime' as const },
  you_liked: { text: 'You liked it too', tone: 'green' as const },
  you_disliked: { text: "You didn't like it", tone: 'red' as const },
  not_rated: { text: "You haven't rated it", tone: 'neutral' as const }
}

// The invite for a film you both want to see.
const movieNight = (title: string) => `We both have ${title.replace(/\s*\(\d{4}\)$/, '')} on our watchlists. Movie night? 🎟️🎟️`

function verdict(score: number, sharedPicks: number) {
  if (sharedPicks >= 3 || score >= 85) return 'Film soulmates 🎬'
  if (score >= 70) return 'Seriously compatible'
  if (score >= 55) return 'Good overlap'
  if (score >= 45) return 'Still figuring it out'
  return 'Opposites attract?'
}

/** "3 films rated alike · 2 you disagree on", with nothing said about a zero. */
function ratedTogether(alike: number, conflicts: number) {
  const films = (n: number) => `${n} ${n === 1 ? 'film' : 'films'}`
  if (!alike) return `${films(conflicts)} you disagree on`
  return `${films(alike)} rated alike${conflicts ? ` · ${conflicts} you disagree on` : ''}`
}

// One lead film: its poster, title and both answers (or, for a next watch, why it's suggested).
function LeadCard({ label, color, lead, name, note }: { label: string; color: string; lead: CompareLead; name: string; note?: string }) {
  return (
    <Card style={styles.lead}>
      <Text style={[styles.leadLabel, { color }]}>{label}</Text>
      <View style={styles.leadRow}>
        <Poster film={lead.film} width={56} variant="thumb" />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.leadTitle}>{lead.film.title}</Text>
          {note ? <Text style={type.small}>{note}</Text> : null}
          <View style={styles.leadAnswers}>
            {lead.mine ? (
              <View style={styles.leadAnswer}>
                <Text style={styles.leadWho} maxFontSizeMultiplier={1.3}>You</Text>
                <ReactionPill reaction={lead.mine} who="You" />
              </View>
            ) : null}
            {lead.theirs ? (
              <View style={styles.leadAnswer}>
                <Text style={styles.leadWho} numberOfLines={1} maxFontSizeMultiplier={1.3}>{name}</Text>
                <ReactionPill reaction={lead.theirs} who={name} />
              </View>
            ) : null}
          </View>
        </View>
        <WatchlistButton filmId={lead.film.id} title={lead.film.title} />
      </View>
    </Card>
  )
}

// Taste comparison with a film friend or match, plus "watch together" ideas.
export default function CompareScreen() {
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>()
  const { user } = useAuth()
  const router = useRouter()
  const [data, setData] = useState<TasteComparison | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [reporting, setReporting] = useState(false)

  useEffect(() => {
    let live = true
    apiFetch<TasteComparison>(`/friends/compare/${encodeURIComponent(userId)}`)
      .then((result) => live && setData(result))
      .catch((err) => live && setError(err instanceof Error ? err.message : 'Could not compare'))
    return () => {
      live = false
    }
  }, [userId, attempt])

  const title = data?.person.name || name || 'Compare'
  const sharedPicks = [...(data?.sharedTopIds || []), ...(data?.sharedBottomIds || [])]
  const hasPicks = (list?: unknown[]) => Boolean(list?.length)
  const theyPicked = hasPicks(data?.theirTopFilms) || hasPicks(data?.theirHatedFilms)
  const iPicked = hasPicks(data?.myTopFilms) || hasPicks(data?.myHatedFilms)
  // No films rated in common and no shared picks: the 50% would be made up, so no number is shown.
  const known = data ? scoreKnown(data) : false
  const h = data?.highlights
  const lead = h && (h.bothLoved || h.split || h.nextWatch) ? h : null
  const samePersonality = data?.person.personality && data.myPersonality && data.person.personality.key === data.myPersonality.key
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title }} />
      {!data && !error && <ActivityIndicator color={colors.lime} style={{ marginTop: 60 }} />}
      {!!error && (
        <>
          <Text style={styles.error}>{error}</Text>
          <Button
            title="Try again"
            icon="refresh"
            variant="secondary"
            size="md"
            style={{ alignSelf: 'center' }}
            onPress={() => {
              setError('')
              setAttempt((n) => n + 1)
            }}
          />
        </>
      )}
      {data && (
        <>
          <View style={styles.hero}>
            <View style={styles.faces}>
              <Avatar uri={user?.photo_url} name={user?.name} size={84} ring />
              <View style={{ marginLeft: -18 }}>
                <Avatar uri={data.person.photo_url} name={data.person.name} size={84} ring />
              </View>
            </View>
            <Text style={[type.h2, { textAlign: 'center' }]}>You and {data.person.name}</Text>
            {known ? (
              <>
                <Text style={styles.score}>{data.score}%</Text>
                <Text style={type.h3}>{verdict(data.score, sharedPicks.length)}</Text>
              </>
            ) : lead ? (
              <Text style={type.small}>From the films you’ve both answered. No score yet.</Text>
            ) : (
              <>
                <Text style={styles.unknown}>🎬</Text>
                <Text style={type.h3}>Too early to tell</Text>
                <Text style={[type.small, { textAlign: 'center' }]}>Rate a few of the same films, or pick your loves and can’t-stands, to see your match.</Text>
              </>
            )}
            {/* The chip keeps to the left of whatever holds it: in a box of its own it stands in the middle, like the rest here. */}
            {sharedPicks.length > 0 && (
              <View>
                <FavouritesChip count={sharedPicks.length} />
              </View>
            )}
            {known && Boolean(data.sharedCount || data.conflicts) && <Text style={type.small}>{ratedTogether(data.sharedCount, data.conflicts)}</Text>}
          </View>

          {/* The films behind the match lead: one both loved, one split, one to watch next. */}
          {lead?.bothLoved && <LeadCard label="YOU BOTH LOVED" color={colors.green} lead={lead.bothLoved} name={data.person.name} />}
          {lead?.split && <LeadCard label="YOU SPLIT ON" color={colors.gold} lead={lead.split} name={data.person.name} />}
          {lead?.nextWatch && (
            <LeadCard
              label={lead.nextWatch.forWhom === 'both' ? 'NEITHER OF YOU HAS SEEN' : 'WATCH NEXT'}
              color={colors.cyan}
              lead={lead.nextWatch}
              name={data.person.name}
              note={nextWatchNote(lead.nextWatch, data.person.name)}
            />
          )}

          <WhyYouMatch reasons={data.reasons || []} surface={colors.bg} />

          {(theyPicked || iPicked) && (
            <Card>
              <SectionTitle
                title="Picks"
                subtitle={sharedPicks.length ? 'Shared picks are ringed. They count most in your match.' : 'A film you both love, or both can’t stand, counts most in a match.'}
              />
              <Text style={styles.favWho}>{data.person.name}</Text>
              {theyPicked ? (
                <FilmPicksRow loved={data.theirTopFilms || []} hated={data.theirHatedFilms || []} size="sm" highlightIds={sharedPicks} />
              ) : (
                <Text style={type.small}>Not picked yet</Text>
              )}
              <Text style={styles.favWho}>You</Text>
              {iPicked ? (
                <FilmPicksRow loved={data.myTopFilms || []} hated={data.myHatedFilms || []} size="sm" highlightIds={sharedPicks} />
              ) : (
                <Button title="Pick your films" icon="ticket" variant="secondary" size="sm" onPress={() => router.push('/edit-profile')} />
              )}
              {!!data.pickClashes?.length && (
                <View style={styles.clash}>
                  <Text style={styles.clashLabel}>SOMETHING TO ARGUE ABOUT</Text>
                  <Text style={styles.clashText}>
                    {data.pickClashes.map((t) => t.replace(/\s*\(\d{4}\)$/, '')).join(' and ')}: one of you loves {data.pickClashes.length > 1 ? 'them' : 'it'}, the other can’t stand {data.pickClashes.length > 1 ? 'them' : 'it'}.
                  </Text>
                </View>
              )}
            </Card>
          )}

          {(data.person.personality || data.myPersonality) && (
            <Card>
              <Text style={type.label}>{samePersonality ? 'Same film personality!' : 'Film personalities'}</Text>
              <View style={styles.personalities}>
                <View style={styles.personality}>
                  <Text style={type.small}>{data.person.name}</Text>
                  <PersonalityBadge personality={data.person.personality} size="sm" />
                  <LevelBadge level={data.person.personality?.level} size="sm" />
                  {!data.person.personality && <Text style={type.small}>Still a Fresh Reel</Text>}
                </View>
                <View style={styles.personality}>
                  <Text style={type.small}>You</Text>
                  <PersonalityBadge personality={data.myPersonality} size="sm" />
                  <LevelBadge level={data.myPersonality?.level} size="sm" />
                  {!data.myPersonality && <Text style={type.small}>Still a Fresh Reel</Text>}
                </View>
              </View>
            </Card>
          )}

          {/* Their pinned stamps (or best three), with the ones you share named. Names and tiers only, never counts. */}
          {data.person.personality?.stamps?.length ? (
            <PinnedStamps
              stamps={data.person.personality.stamps}
              title={
                data.person.personality.stamps.some((s) => data.myPersonality?.stamps?.some((m) => m.key === s.key && m.tier === s.tier))
                  ? `${data.person.name}’s stamps · you both have ${data.person.personality.stamps.filter((s) => data.myPersonality?.stamps?.some((m) => m.key === s.key && m.tier === s.tier)).length}`
                  : `${data.person.name}’s stamps`
              }
            />
          ) : null}

          {/* Older profiles with only an all-time favourite and no picks. */}
          {!theyPicked && !iPicked && (
            <Card>
              <Text style={type.label}>All-time favourites</Text>
              <View style={{ gap: 6 }}>
                <Text style={styles.favLine}>
                  <Text style={styles.favWho}>{data.person.name}: </Text>
                  {data.theirFavorite ? data.theirFavorite.title : 'not chosen yet'}
                </Text>
                {data.theirFavorite && RELATION[data.theirFavorite.relation] && (
                  <Tag label={RELATION[data.theirFavorite.relation].text} tone={RELATION[data.theirFavorite.relation].tone} />
                )}
                <Text style={styles.favLine}>
                  <Text style={styles.favWho}>You: </Text>
                  {data.myFavorite || 'not chosen yet (You → Edit profile)'}
                </Text>
              </View>
            </Card>
          )}

          {data.sharedLoved.length > 0 && (
            <>
              <SectionTitle title="You both loved" />
              <View style={styles.tags}>
                {data.sharedLoved.slice(0, 14).map((t) => (
                  <Tag key={t} label={t} tone="pink" icon="heart" />
                ))}
              </View>
            </>
          )}
          {data.sharedHated.length > 0 && (
            <>
              <SectionTitle title="You both passed on" />
              <View style={styles.tags}>
                {data.sharedHated.slice(0, 10).map((t) => (
                  <Tag key={t} label={t} tone="red" icon="close" />
                ))}
              </View>
            </>
          )}

          {!!data.bothWatchlist?.length && (
            <>
              <SectionTitle title="On both your watchlists" />
              <Card>
                <Text style={type.small}>
                  You both saved {data.bothWatchlist.length === 1 ? 'this film to watch. Turn it' : 'these films to watch. Turn one'} into a movie night.
                </Text>
                <View style={styles.tags}>
                  {data.bothWatchlist.map((film) => (
                    <Tag key={film.id} label={film.title} tone="lime" icon="ticket" />
                  ))}
                </View>
                {data.isMatch ? (
                  <Button
                    title="Plan a movie night"
                    icon="chatbubble-ellipses"
                    onPress={() =>
                      router.push({
                        pathname: '/chat/[userId]',
                        params: { userId: String(data.person.id), name: data.person.name, draft: movieNight(data.bothWatchlist![0].title) }
                      })
                    }
                  />
                ) : (
                  <Button
                    title="Suggest a movie night"
                    icon="share-social"
                    variant="secondary"
                    onPress={() => Share.share({ message: movieNight(data.bothWatchlist![0].title) }).catch(() => null)}
                  />
                )}
              </Card>
            </>
          )}

          <SectionTitle title="Watch together" />
          <Card>
            {data.watchTogether.forYou.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text style={type.small}>{data.person.name} loved these. You haven&apos;t rated them yet:</Text>
                <View style={styles.tags}>
                  {data.watchTogether.forYou.map((t) => (
                    <Tag key={t} label={t} tone="cyan" icon="film" />
                  ))}
                </View>
              </View>
            )}
            {data.watchTogether.forThem.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text style={type.small}>You loved these. {data.person.name} hasn&apos;t rated them yet:</Text>
                <View style={styles.tags}>
                  {data.watchTogether.forThem.map((t) => (
                    <Tag key={t} label={t} tone="violet" icon="film" />
                  ))}
                </View>
              </View>
            )}
            {!data.watchTogether.forYou.length && !data.watchTogether.forThem.length && (
              <Text style={type.small}>Rate more films and ideas show up here.</Text>
            )}
          </Card>

          <Pressable onPress={() => setReporting(true)} accessibilityRole="button" style={styles.reportBtn}>
            <Text style={styles.reportText}>Report or block {data.person.name}</Text>
          </Pressable>
          <ReportSheet
            visible={reporting}
            userId={String(userId)}
            userName={data.person.name}
            onClose={() => setReporting(false)}
            onReported={(blocked) => {
              setReporting(false)
              if (!blocked) Alert.alert('Thanks for reporting', 'Our team reviews every report within 24 hours.')
              else if (router.canGoBack()) router.back()
              else router.replace('/(tabs)/home')
            }}
          />
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  error: { color: colors.red, marginTop: 24, textAlign: 'center' },
  hero: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  faces: { flexDirection: 'row', marginBottom: 6 },
  score: { fontFamily: fonts.display, color: colors.lime, fontSize: 48, lineHeight: 54, letterSpacing: -2 },
  unknown: { fontSize: 56, lineHeight: 70 },
  personalities: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  personality: { flexGrow: 1, maxWidth: '100%', gap: 6 },
  favLine: { color: colors.text, fontSize: 15, lineHeight: 21 },
  favWho: { color: colors.muted },
  clash: { gap: 4, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  clashLabel: { fontFamily: fonts.semi, color: colors.violet, fontSize: 11, letterSpacing: 1.3 },
  clashText: { color: colors.soft, fontSize: 14, lineHeight: 20 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  card: { borderRadius: radii.lg },
  lead: { gap: 8 },
  leadLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.3 },
  leadRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  leadTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 16 },
  leadAnswers: { gap: 4 },
  leadAnswer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  leadWho: { color: colors.muted, fontSize: 12, width: 64 },
  reportBtn: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 12, marginTop: 8 },
  reportText: { color: colors.muted, fontSize: 13, textDecorationLine: 'underline' }
})
