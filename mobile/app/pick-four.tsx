import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TopFourPicker } from '../components/TopFourPicker'
import { currentPicks } from '../components/FilmPicksPicker'
import { KeyboardRoom } from '../components/ui'
import { useAuth } from '../lib/auth'
import { clearTopFourPending, keepPicks, keptPicks } from '../lib/topFourPending'
import { colors } from '../lib/theme'
import { EMPTY_TOP_FOUR, type TopFour } from '../lib/topFour'

// The top four for an account whose sign-up closed before they were saved (app/index.tsx sends people
// here). The same picker as the last sign-up step, with the films they had already picked.
export default function PickFourScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, refreshUser } = useAuth()
  const userId = user?.id
  const [picks, setPicks] = useState<TopFour | null>(null)
  const [saved] = useState<TopFour>(() => (user ? currentPicks(user) : EMPTY_TOP_FOUR))

  useEffect(() => {
    if (!userId) return
    let live = true
    keptPicks(userId)
      .catch(() => EMPTY_TOP_FOUR)
      .then((kept) => live && setPicks(kept.loved.length + kept.hated.length ? kept : saved))
    return () => {
      live = false
    }
  }, [userId, saved])

  function pick(next: TopFour) {
    setPicks(next)
    if (userId) keepPicks(userId, next).catch(() => null)
  }

  async function done() {
    await clearTopFourPending().catch(() => null)
    await refreshUser().catch(() => null)
    router.replace('/(tabs)/home')
  }

  return (
    // Fits the screen; only the picker's list of films scrolls.
    <KeyboardRoom style={styles.screen}>
      <View style={[styles.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
        {picks ? <TopFourPicker picks={picks} onChange={pick} onSaved={done} /> : <ActivityIndicator color={colors.lime} size="large" style={{ marginTop: 48 }} />}
      </View>
    </KeyboardRoom>
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg },
  body: { flex: 1, paddingHorizontal: 24 }
})
