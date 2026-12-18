import { Redirect } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Button } from '../components/ui'
import { useAuth } from '../lib/auth'
import { needsTopFour } from '../lib/topFour'
import { topFourPendingFor } from '../lib/topFourPending'
import { colors, type } from '../lib/theme'
import { SLOW_HINT, useSlowHint } from '../lib/useSlowHint'

export default function Index() {
  const { user, ready, offline, retryRestore } = useAuth()
  // A sign-up that closed before its top four were saved comes back to them (only that account, only
  // while it still has no picks; older accounts are never sent there).
  const [checked, setChecked] = useState<{ userId: string; pending: boolean } | null>(null)
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    let live = true
    topFourPendingFor(userId)
      .then((pending) => live && setChecked({ userId, pending }))
      .catch(() => live && setChecked({ userId, pending: false }))
    return () => {
      live = false
    }
  }, [userId])
  const pending = !user ? false : checked?.userId === user.id ? checked.pending : null
  const waiting = !ready || (Boolean(user) && pending === null)
  // A first open after a quiet spell waits for the server to wake: after 5 s, say so instead of a bare spinner.
  const slow = useSlowHint(waiting)

  if (waiting) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.lime} size="large" />
        {slow && <Text style={[type.small, styles.hint]}>{SLOW_HINT}</Text>}
      </View>
    )
  }

  if (!user && offline) {
    return (
      <View style={styles.center}>
        <Text style={styles.emoji}>📡</Text>
        <Text style={type.h2}>Can&apos;t reach TwoTickets</Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>Check your connection. You&apos;re still signed in.</Text>
        <Button title="Try again" onPress={retryRestore} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      </View>
    )
  }

  if (!user) return <Redirect href="/welcome" />
  if (pending && needsTopFour(user)) return <Redirect href="/pick-four" />
  return <Redirect href="/(tabs)/home" />
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  emoji: { fontSize: 44 },
  hint: { textAlign: 'center', maxWidth: 300, marginTop: 8 }
})
