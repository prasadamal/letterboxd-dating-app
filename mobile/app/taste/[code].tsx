import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TasteCardView, type TasteCard } from '../../components/TasteCardView'
import { Button, FromAriyoo } from '../../components/ui'
import { apiFetch } from '../../lib/api'
import { linkIsBad } from '../../lib/linkError'
import { useAuth } from '../../lib/auth'
import { colors, fonts, radii, type } from '../../lib/theme'
import { SLOW_HINT, useSlowHint } from '../../lib/useSlowHint'

// A member's public taste card (shared from the You tab), opened from a link: ariyoo.app/twotickets/taste/<code>.
// No sign-in needed. It used to live on the API's own web page, which can take a minute to wake; this page
// is part of the web version, so it opens at once and says so if the card itself is slow. A private card
// (or one made private again) shows nothing but that.
export default function TasteCardScreen() {
  const { code } = useLocalSearchParams<{ code: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const [card, setCard] = useState<TasteCard | null>(null)
  // Why the card isn't on screen: no such public card, or it couldn't be loaded (then it can be tried again).
  const [problem, setProblem] = useState<'link' | 'connection' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const slow = useSlowHint(!card && !problem)

  useEffect(() => {
    let live = true
    apiFetch<{ card: TasteCard }>(`/public/taste/${encodeURIComponent(String(code || ''))}`)
      .then((data) => {
        if (!live) return
        setCard(data.card)
        if (typeof document !== 'undefined') document.title = `${data.card.name}'s film taste · TwoTickets`
      })
      .catch((err) => live && setProblem(linkIsBad(err) ? 'link' : 'connection'))
    return () => {
      live = false
    }
  }, [code, attempt])

  const open = () => router.replace(user ? '/(tabs)/home' : '/welcome')

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }]}>
      <Text style={styles.brand}>TwoTickets</Text>
      {!card && !problem && (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.lime} />
          <Text style={type.small}>{slow ? SLOW_HINT : 'Loading the taste card…'}</Text>
        </View>
      )}
      {problem === 'link' && (
        <View style={styles.panel}>
          <Text style={type.h2}>This taste card is private, or the link is mistyped.</Text>
          <Text style={type.body}>You can still join and build your own.</Text>
          <Button title="Get TwoTickets" icon="arrow-forward" onPress={open} />
        </View>
      )}
      {problem === 'connection' && (
        <View style={styles.panel}>
          <Text style={type.h2}>Couldn’t load the taste card.</Text>
          <Text style={type.body}>Check your connection and try again.</Text>
          <Button
            title="Try again"
            icon="refresh"
            onPress={() => {
              setProblem(null)
              setAttempt((n) => n + 1)
            }}
          />
        </View>
      )}
      {card && <TasteCardView card={card} signedIn={Boolean(user)} onOpen={open} />}
      <FromAriyoo />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 24, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  brand: { fontFamily: fonts.display, fontSize: 18, color: colors.text, letterSpacing: 2 },
  loading: { alignItems: 'center', gap: 12, paddingVertical: 48 },
  panel: { backgroundColor: colors.card, borderRadius: radii.lg, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border }
})
