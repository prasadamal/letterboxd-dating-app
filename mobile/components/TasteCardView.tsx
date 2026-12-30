import { LinearGradient } from 'expo-linear-gradient'
import { Share, StyleSheet, Text, View } from 'react-native'
import { colors, fonts, radii, type } from '../lib/theme'
import type { StampBadge, TopFilm } from '../lib/types'
import { PinnedStamps } from './Stamps'
import { Button, Poster } from './ui'

export type TasteCard = {
  name: string
  code: string
  liked: number
  disliked: number
  bestStreak?: number
  personality?: { name: string; emoji?: string; tagline?: string; colors?: [string, string]; traits?: string[] } | null
  topFilms?: TopFilm[]
  hatedFilms?: TopFilm[]
  topGenres?: string[]
  // The stamps they pinned, or their best three (older servers send none).
  stamps?: StampBadge[]
}

const posterFilm = (film: TopFilm) => ({ ...film, origin_language: film.origin_language ?? undefined })

/**
 * A taste card as anyone with the link sees it. The public page and the owner's "Preview as a visitor"
 * both draw this, so the preview is exactly the page. Never shows email, exact location or chats.
 */
export function TasteCardView({ card, signedIn, onOpen }: { card: TasteCard; signedIn: boolean; onOpen: () => void }) {
  const persona = card.personality
  const [from, to] = persona?.colors || ['#2A2A35', '#55556B']
  const open = onOpen
  const user = signedIn
  return (
    <>
      <LinearGradient colors={[from, to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.persona}>
        <Text style={styles.kicker}>{persona ? `${card.name}’s film personality` : 'Film taste'}</Text>
        <Text style={styles.emoji}>{persona?.emoji || '🎬'}</Text>
        {!persona && <Text style={styles.lead}>{`${card.name}’s`}</Text>}
        <Text style={styles.personaName} accessibilityRole="header">
          {persona ? persona.name : 'taste card'}
        </Text>
        {!!persona?.tagline && <Text style={styles.lead}>{persona.tagline}</Text>}
      </LinearGradient>

      <View style={styles.stats}>
        <Stat value={card.liked} label="loved" />
        <Stat value={card.disliked} label="not for them" />
        {!!card.bestStreak && <Stat value={card.bestStreak} label="best streak" />}
      </View>

      <PinnedStamps stamps={card.stamps} />

      {[
        ['Loves most', card.topFilms || []],
        ['Can’t stand', card.hatedFilms || []]
      ].map(([label, films]) =>
        (films as TopFilm[]).length ? (
          <View key={label as string} style={styles.panel}>
            <Text style={type.label}>{label as string}</Text>
            <View style={styles.posters}>
              {(films as TopFilm[]).map((film) => (
                <View key={film.id} style={{ width: 96 }} accessible accessibilityLabel={film.title}>
                  <Poster film={posterFilm(film)} width={96} />
                </View>
              ))}
            </View>
          </View>
        ) : null
      )}

      {!!card.topGenres?.length && (
        <View style={styles.panel}>
          <Text style={type.label}>Into</Text>
          <Text style={type.body}>{card.topGenres.join(' · ')}</Text>
        </View>
      )}

      <View style={styles.panel}>
        <Text style={type.h2}>How well do your tastes match?</Text>
        <Text style={type.body}>Swipe today’s films on TwoTickets, then add {card.name}’s friend code in Film friends to see your match.</Text>
        <View style={styles.codeRow}>
          <Text style={styles.code} selectable>
            {card.code}
          </Text>
          <Button title="Share" size="sm" variant="secondary" onPress={() => Share.share({ message: card.code }).catch(() => null)} />
        </View>
        <Button title={user ? 'Open TwoTickets' : 'Get TwoTickets'} icon="arrow-forward" onPress={open} />
      </View>
      <Text style={type.small}>Only what {card.name} chose to share. Never shown: email, exact location, photo or chats.</Text>
    </>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={type.small}>{label}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.card, borderRadius: radii.lg, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border },
  persona: { borderRadius: radii.lg, padding: 22, gap: 6 },
  kicker: { ...type.label, color: 'rgba(255,255,255,0.85)' },
  emoji: { fontSize: 40 },
  lead: { fontFamily: fonts.body, fontSize: 15, color: '#fff' },
  personaName: { fontFamily: fonts.display, fontSize: 30, lineHeight: 34, color: '#fff' },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radii.md, padding: 14, gap: 2, borderWidth: 1, borderColor: colors.border },
  statValue: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  posters: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  codeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  code: { fontFamily: fonts.display, fontSize: 22, letterSpacing: 2, color: colors.text }
})
