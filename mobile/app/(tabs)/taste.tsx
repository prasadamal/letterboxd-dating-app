import { useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { FilmExplorer } from '../../components/FilmExplorer'
import { Button, FormScroll, ScreenHeader, TAB_BAR_SPACE } from '../../components/ui'
import { colors } from '../../lib/theme'
import { useTopOnTab } from '../../lib/useTopOnTab'

// Explore: search and rate any film, or rate the editorial picks (Shuffle for more).
export default function ExploreScreen() {
  const router = useRouter()
  const page = useTopOnTab()
  return (
    <FormScroll page={page} style={styles.screen} contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 16 }}>
      <ScreenHeader
        title="Explore"
        subtitle="Rate anything you've seen. Every rating sharpens your matches."
      />
      <View style={styles.body}>
        <View style={styles.shortcuts}>
          <Button title="Film diary" size="sm" variant="secondary" icon="book-outline" onPress={() => router.push('/diary')} style={{ flex: 1 }} />
          <Button title="Watchlist" size="sm" variant="secondary" icon="bookmark-outline" onPress={() => router.push('/watchlist')} style={{ flex: 1 }} />
        </View>
        <FilmExplorer />
      </View>
    </FormScroll>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20 },
  shortcuts: { flexDirection: 'row', gap: 10, marginBottom: 14 }
})
