import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { FilmExplorer } from '../../components/FilmExplorer'
import { Button, ScreenHeader, TAB_BAR_SPACE } from '../../components/ui'
import { colors } from '../../lib/theme'

// Explore: search and rate any film, or rate films you haven't answered yet (more load near the bottom).
export default function ExploreScreen() {
  const router = useRouter()
  const [moreSignal, setMoreSignal] = useState(0)
  const lastAsk = useRef(0)
  // Near the bottom: ask the list for its next page (at most once a second while scrolling).
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent
    if (layoutMeasurement.height + contentOffset.y < contentSize.height - 600) return
    const now = Date.now()
    if (now - lastAsk.current < 1000) return
    lastAsk.current = now
    setMoreSignal((n) => n + 1)
  }
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 16 }}
      keyboardShouldPersistTaps="handled"
      onScroll={onScroll}
      scrollEventThrottle={200}
    >
      <ScreenHeader
        title="Explore"
        subtitle="Rate anything you've seen. Every rating sharpens your matches."
      />
      <View style={styles.body}>
        <View style={styles.shortcuts}>
          <Button title="Film diary" size="sm" variant="secondary" icon="book-outline" onPress={() => router.push('/diary')} style={{ flex: 1 }} />
          <Button title="Watchlist" size="sm" variant="secondary" icon="bookmark-outline" onPress={() => router.push('/watchlist')} style={{ flex: 1 }} />
        </View>
        <FilmExplorer moreSignal={moreSignal} />
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20 },
  shortcuts: { flexDirection: 'row', gap: 10, marginBottom: 14 }
})
