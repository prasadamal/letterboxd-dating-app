import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TasteCardView, type TasteCard } from '../../components/TasteCardView'
import { Button, FromAriyoo } from '../../components/ui'
import { apiFetch } from '../../lib/api'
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
  const [error, setError] = useState('')
  const slow = useSlowHint(!card && !error)

  useEffect(() => {
    let live = true
    apiFetch<{ card: TasteCard }>(`/public/taste/${encodeURIComponent(String(code || ''))}`)
      .then((data) => {
        if (!live) return
        setCard(data.card)
        if (typeof document !== 'undefined') document.title = `${data.card.name}'s film taste · TwoTickets`
      })
      .catch(() => live && setError('This taste card is private, or the link is mistyped.'))
    return () => {
      live = false
    }
  }, [code])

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
