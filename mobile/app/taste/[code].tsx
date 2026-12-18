import { LinearGradient } from 'expo-linear-gradient'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, FromAriyoo, Poster } from '../../components/ui'
import { apiFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { colors, fonts, radii, type } from '../../lib/theme'
import type { TopFilm } from '../../lib/types'
import { SLOW_HINT, useSlowHint } from '../../lib/useSlowHint'

type Card = {
  name: string
  code: string
  liked: number
  disliked: number
  bestStreak?: number
  personality?: { name: string; emoji?: string; tagline?: string; colors?: [string, string]; traits?: string[] } | null
  topFilms?: TopFilm[]
  hatedFilms?: TopFilm[]
  topGenres?: string[]
}

const posterFilm = (film: TopFilm) => ({ ...film, origin_language: film.origin_language ?? undefined })

// A member's public taste card (shared from the You tab), opened from a link: ariyoo.app/twotickets/taste/<code>.
// No sign-in needed. It used to live on the API's own web page, which can take a minute to wake; this page
// is part of the web version, so it opens at once and says so if the card itself is slow.
export default function TasteCardScreen() {
  const { code } = useLocalSearchParams<{ code: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const [card, setCard] = useState<Card | null>(null)
  const [error, setError] = useState('')
  const slow = useSlowHint(!card && !error)

  useEffect(() => {
    let live = true
    apiFetch<{ card: Card }>(`/public/taste/${encodeURIComponent(String(code || ''))}`)
      .then((data) => {
        if (!live) return
        setCard(data.card)
        if (typeof document !== 'undefined') document.title = `${data.card.name}'s film taste · TwoTickets`
      })
      .catch(() => live && setError('This taste card isn’t available. It may have been made private.'))
    return () => {
      live = false
    }
  }, [code])

  const persona = card?.personality
  const [from, to] = persona?.colors || ['#2A2A35', '#55556B']
  const open = () => router.replace(user ? '/(tabs)/home' : '/welcome')

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }]}>
      <Text style={styles.brand}>TwoTickets</Text>
      {!card && !error && (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.lime} />
          <Text style={type.small}>{slow ? SLOW_HINT : 'Loading the taste card…'}</Text>
        </View>
      )}
      {!!error && (
        <View style={styles.panel}>
          <Text style={type.h2}>{error}</Text>
          <Text style={type.body}>You can still join and build your own.</Text>
          <Button title="Get TwoTickets" icon="arrow-forward" onPress={open} />
        </View>
      )}
      {card && (
        <>
          <LinearGradient colors={[from, to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.persona}>
            <Text style={styles.kicker}>{persona ? 'Film personality' : 'Film taste'}</Text>
            <Text style={styles.emoji}>{persona?.emoji || '🎬'}</Text>
            <Text style={styles.lead}>{persona ? `${card.name} is a` : `${card.name}'s`}</Text>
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
          <Text style={type.small}>Only what {card.name} chose to share. No photo, age or location.</Text>
        </>
      )}
      <FromAriyoo />
    </ScrollView>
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
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 24, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  brand: { fontFamily: fonts.display, fontSize: 18, color: colors.text, letterSpacing: 2 },
  loading: { alignItems: 'center', gap: 12, paddingVertical: 48 },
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
