import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TopFourPicker } from '../components/TopFourPicker'
import { currentPicks } from '../components/FilmPicksPicker'
import { KeyboardRoom } from '../components/ui'
import { useAuth } from '../lib/auth'
import { clearTopFourPending } from '../lib/topFourPending'
import { colors } from '../lib/theme'
import type { TopFour } from '../lib/topFour'

// The top four for an account whose sign-up closed before they were saved (app/index.tsx sends people
// here). The same picker as the last sign-up step.
export default function PickFourScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, refreshUser } = useAuth()
  const [picks, setPicks] = useState<TopFour>(() => (user ? currentPicks(user) : { loved: [], hated: [] }))

  async function done() {
    await clearTopFourPending().catch(() => null)
    await refreshUser().catch(() => null)
    router.replace('/(tabs)/home')
  }

  return (
    // Fits the screen; only the picker's list of films scrolls.
    <KeyboardRoom style={styles.screen}>
      <View style={[styles.body, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 16 }]}>
        <TopFourPicker picks={picks} onChange={setPicks} onSaved={done} />
      </View>
    </KeyboardRoom>
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg },
  body: { flex: 1, paddingHorizontal: 24 }
})
