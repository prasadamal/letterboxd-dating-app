import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TasteCardView, type TasteCard } from '../components/TasteCardView'
import { apiFetch } from '../lib/api'
import { leave } from '../lib/leave'
import { colors, fonts, radii } from '../lib/theme'

// "Preview as a visitor": the member's own Taste Card drawn exactly as the public page draws it, with what a
// visitor gets today: the card when it is public, and only "this card is private" when it isn't.
export default function CardPreviewScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [data, setData] = useState<{ public: boolean; card: TasteCard } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    apiFetch<{ public: boolean; card: TasteCard }>('/users/taste-card/preview')
      .then((d) => live && setData(d))
      .catch((err) => live && setError(err instanceof Error ? err.message : 'Could not load your card'))
    return () => {
      live = false
    }
  }, [])

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}>
      {!data && !error && <ActivityIndicator color={colors.lime} style={{ marginTop: 40 }} />}
      {!!error && <Text style={styles.error}>{error}</Text>}
      {data && (
        <>
          <View style={[styles.banner, data.public ? styles.bannerPublic : null]}>
            <Ionicons name={data.public ? 'globe-outline' : 'lock-closed-outline'} size={16} color={data.public ? colors.green : colors.soft} />
            <Text style={styles.bannerText}>
              {data.public
                ? 'Public. This is exactly what anyone with your link sees.'
                : 'Private. Anyone opening your link sees only “This taste card is private”. Below is what they would see if you made it public.'}
            </Text>
          </View>
          <TasteCardView card={data.card} signedIn onOpen={() => leave(router, '/(tabs)/profile')} />
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 24, paddingTop: 16, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  banner: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', borderRadius: radii.md, padding: 12, backgroundColor: colors.cardHigh },
  bannerPublic: { backgroundColor: 'rgba(95,211,160,0.15)' },
  bannerText: { flex: 1, fontFamily: fonts.semi, color: colors.text, fontSize: 14, lineHeight: 20 },
  error: { color: colors.red, textAlign: 'center', marginTop: 24 }
})
