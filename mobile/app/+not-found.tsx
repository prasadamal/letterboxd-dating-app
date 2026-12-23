import { useRouter } from 'expo-router'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import { Button, EmptyState } from '../components/ui'
import { takeDestination } from '../lib/returnTo'
import { colors } from '../lib/theme'

// A link to a screen that doesn't exist: mistyped, or cut short in a message. Without this file Expo Router shows a
// page meant for developers, outside this app's layout, so the web version stayed on its launch picture for good.
export default function NotFoundScreen() {
  const router = useRouter()
  // Signed out, the web version remembers a link to open after logging in. Not this one.
  useEffect(() => { takeDestination() }, [])
  return (
    <View style={styles.screen}>
      <EmptyState emoji="🎟️" title="We couldn’t find that page" body="The link may be incomplete or out of date.">
        <Button title="Open TwoTickets" onPress={() => router.replace('/')} />
      </EmptyState>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', backgroundColor: colors.bg, padding: 20 }
})
