import { useRouter } from 'expo-router'
import { StyleSheet } from 'react-native'
import { MeetPreferences } from '../components/MeetPreferences'
import { FormScroll } from '../components/ui'
import { useAuth } from '../lib/auth'
import { hasMeetIdentity } from '../lib/meetState'
import { colors } from '../lib/theme'

// "Count me in" on People, for someone who hasn't said who they are yet; later, the same answers to change.
export default function MeetSetupScreen() {
  const router = useRouter()
  const { user } = useAuth()
  if (!user) return null
  const joining = user.dating_enabled === false || !hasMeetIdentity(user)
  return (
    <FormScroll style={styles.screen} contentContainerStyle={styles.content}>
      <MeetPreferences
        key={user.id}
        joining={joining}
        action={joining ? 'Count me in' : 'Save'}
        onSaved={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/dating'))}
      />
    </FormScroll>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 48 }
})
