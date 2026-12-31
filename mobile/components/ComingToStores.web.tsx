import Ionicons from '@expo/vector-icons/Ionicons'
import { StyleSheet, Text, View } from 'react-native'
import { useScreenSize } from '../lib/screenSize'
import { colors, fonts } from '../lib/theme'

/**
 * The phone apps are on their way. Only in the web version's own file: an app may not name the other phone's store, so in the
 * phone apps this is nothing at all (ComingToStores.tsx). On launch day (WHATS_LEFT.md) this
 * becomes the way to the app in the store.
 */
export function ComingToStores() {
  // One line on every phone: the narrowest go without the little phone, and with slightly smaller letters.
  const narrow = useScreenSize().width < 375
  return (
    <View style={styles.row}>
      {narrow ? null : <Ionicons name="phone-portrait-outline" size={16} color={colors.lime} />}
      <Text style={[styles.text, narrow && styles.textNarrow]}>Coming soon to Google Play and the App Store</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  text: { flexShrink: 1, fontFamily: fonts.semi, fontSize: 13, lineHeight: 18, color: colors.text },
  textNarrow: { fontSize: 12 }
})
