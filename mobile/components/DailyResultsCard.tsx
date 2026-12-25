import { Ionicons } from '@expo/vector-icons'
import { WatchlistButton } from './WatchlistButton'
import { ChallengeFriend } from './ChallengeFriend'
import { useEffect, useMemo, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii, type } from '../lib/theme'
import type { DailyResults, DebateFilm } from '../lib/types'
import { ReactionPill } from './ReactionPill'
import { Button, Poster } from './ui'
import { DailyStoryCard, ShareCardSheet } from './StoryCards'
import { dailyStory, dailyStoryText } from '../lib/storyCards'
import { WEB_URL } from '../lib/profileOptions'

const VOTE = {
  love: { icon: 'heart' as const, color: colors.pink, label: 'You liked it' },
  hate: { icon: 'close' as const, color: colors.red, label: "You didn't like it" },
  meh: { icon: 'remove' as const, color: colors.gold, label: 'You saw it, so-so' },
  skip: { icon: 'eye-off' as const, color: colors.cyan, label: "You haven't seen it" }
}

// Time until the next UTC midnight, when everyone's new films arrive.
function untilNextDrop(now = new Date()) {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  const minutes = Math.max(0, Math.round((next - now.getTime()) / 60000))
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h}h ${m}m` : `${m}m`
}

// What sparked the debate: a film you and the room agreed on, or one where it went the other way.
function DebateCard({ label, color, debate, film }: { label: string; color: string; debate: DebateFilm; film?: DailyResults['films'][number] }) {
  const pct = debate.likedPercent
  return (
    <View style={styles.debate} accessible accessibilityLabel={`${label}. ${debate.title}. ${pct}% liked it, ${100 - pct}% didn't, ${debate.votes} votes.`}>
      <Text style={[styles.debateLabel, { color }]}>{label}</Text>
      <View style={styles.debateRow}>
        {film ? <Poster film={film} width={44} height={60} variant="thumb" /> : null}
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.debateTitle} numberOfLines={2}>
            {debate.title}
          </Text>
          <View style={styles.youRow}>
            <Text style={type.small}>You:</Text>
            <ReactionPill reaction={debate.myRating} who="You" />
          </View>
          <View style={styles.splitTrack}>
            <View style={[styles.splitLike, { flex: Math.max(pct, 1) }]} />
            <View style={[styles.splitNope, { flex: Math.max(100 - pct, 1) }]} />
          </View>
          <Text style={type.small}>
            {pct}% liked it, {100 - pct}% didn’t · {debate.votes} {debate.votes === 1 ? 'vote' : 'votes'}
          </Text>
        </View>
      </View>
    </View>
  )
}

// Today's films as a receipt: your verdict, the film, and how many people liked it.
export function DailyResultsCard({ results }: { results: DailyResults }) {
  const [countdown, setCountdown] = useState(untilNextDrop())
  useEffect(() => {
    const timer = setInterval(() => setCountdown(untilNextDrop()), 30000)
    return () => clearInterval(timer)
  }, [])

  const agreement = results.comparable ? Math.round((results.agreed / results.comparable) * 100) : null
  const [sharing, setSharing] = useState(false)
  const story = useMemo(() => dailyStory(results), [results])

  return (
    <View style={styles.card}>
      <Text style={type.h2}>{results.complete ? "Today's verdicts are in" : 'Your verdicts so far'}</Text>

      {/* Lead with what sparked the debate; with too few votes, say so instead of forcing a verdict. */}
      {results.debate && results.played > 0 ? (
        results.debate.enough ? (
          <>
            {results.debate.agreed && (
              <DebateCard label="YOU AND THE ROOM AGREED" color={colors.green} debate={results.debate.agreed} film={results.films.find((f) => f.id === results.debate?.agreed?.id)} />
            )}
            {results.debate.disagreed && (
              <DebateCard label="THE ROOM DISAGREED" color={colors.gold} debate={results.debate.disagreed} film={results.films.find((f) => f.id === results.debate?.disagreed?.id)} />
            )}
          </>
        ) : (
          <View style={styles.debate}>
            <Text style={type.h3}>Not enough ratings yet</Text>
            <Text style={type.small}>
              We need at least {results.debate.minVotes} votes on a film before calling a verdict. Check back later today.
            </Text>
          </View>
        )
      ) : null}

      {agreement !== null && (
        <View style={styles.agreeRow}>
          <Text style={styles.agreeValue}>{agreement}%</Text>
          <Text style={[type.small, { flex: 1 }]}>
            in sync with the crowd ({results.agreed} of {results.comparable} films).{' '}
            {agreement >= 70 ? 'Certified crowd-pleaser.' : agreement <= 35 ? 'Proud contrarian 🌶️' : 'Nicely balanced.'}
          </Text>
        </View>
      )}

      <View style={styles.list}>
        {results.films.map((film) => {
          const vote = film.myRating ? VOTE[film.myRating] : null
          const pct = film.likedPercent
          return (
            <View key={film.id} style={styles.row}>
              <View style={styles.rowInfo} accessible accessibilityLabel={`${film.title}. ${vote?.label ?? 'Not rated'}. ${pct ?? 0}% liked it.`}>
              <Poster film={film} width={30} height={40} variant="thumb" />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {film.title}
                </Text>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${pct ?? 0}%` }]} />
                </View>
              </View>
              <Text style={styles.pct} numberOfLines={1} maxFontSizeMultiplier={1.3}>{pct == null ? '–' : `${pct}%`}</Text>
              <View style={[styles.vote, { backgroundColor: vote ? vote.color : colors.cardHigh }]}>
                {vote && <Ionicons name={vote.icon} size={13} color={colors.onLime} />}
              </View>
              </View>
              {film.myRating === 'skip' && <WatchlistButton filmId={film.id} title={film.title} size={30} />}
            </View>
          )
        })}
      </View>
      <Text style={styles.hint}>Bars show how many people liked each film</Text>

      {(results.mostDivisive || results.crowdFavourite) && (
        <View style={styles.facts}>
          {results.crowdFavourite && (
            <Text style={styles.fact}>
              🏆 Crowd favourite: <Text style={styles.factStrong}>{results.crowdFavourite.title}</Text> ({results.crowdFavourite.likedPercent}%)
            </Text>
          )}
          {results.mostDivisive && results.mostDivisive.id !== results.crowdFavourite?.id && (
            <Text style={styles.fact}>
              ⚔️ Most divisive: <Text style={styles.factStrong}>{results.mostDivisive.title}</Text> ({results.mostDivisive.likedPercent}%)
            </Text>
          )}
        </View>
      )}

      {results.complete && <ChallengeFriend total={results.total} />}

      <Button
        title="Share my results"
        icon="share-social"
        onPress={() => {
          haptic.tap()
          setSharing(true)
        }}
      />
      <ShareCardSheet
        visible={sharing}
        onClose={() => setSharing(false)}
        title="Share your daily ten"
        text={dailyStoryText(story, results.shareText, WEB_URL)}
        renderCard={(ref) => <DailyStoryCard ref={ref} story={story} />}
      />
      <Text style={styles.next}>New films in {countdown}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.border, padding: 18, gap: 14 },
  agreeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  agreeValue: { fontFamily: fonts.display, fontSize: 40, color: colors.lime, letterSpacing: -1.5 },
  list: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: fonts.semi, color: colors.text, fontSize: 14 },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2, backgroundColor: colors.lime },
  pct: { fontFamily: fonts.bold, color: colors.soft, fontSize: 13, minWidth: 40, textAlign: 'right' },
  vote: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  hint: { color: colors.faint, fontSize: 11, textAlign: 'center', marginTop: -4 },
  facts: { gap: 6 },
  fact: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  factStrong: { color: colors.text, fontFamily: fonts.bodyBold },
  next: { color: colors.faint, fontSize: 12, textAlign: 'center', marginTop: -4 },
  debate: { backgroundColor: colors.cardHigh, borderRadius: radii.lg, padding: 14, gap: 8 },
  debateLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.3 },
  debateRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  debateTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 16 },
  youRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  splitTrack: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2 },
  splitLike: { backgroundColor: colors.pink },
  splitNope: { backgroundColor: colors.red }
})
