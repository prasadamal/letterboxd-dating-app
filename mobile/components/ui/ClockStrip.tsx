import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors } from '../../lib/theme'

// Pages without a title bar scroll up behind the phone's clock and battery, where the words ran into each other.
// This keeps that strip in the page's own colour. (Nothing in a browser tab, where the page starts below them.)
export function ClockStrip() {
  const { top } = useSafeAreaInsets()
  return top > 0 ? <View pointerEvents="none" style={[styles.strip, { height: top }]} /> : null
}

const styles = StyleSheet.create({
  strip: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.bg }
})
