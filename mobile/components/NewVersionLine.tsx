import { Ionicons } from '@expo/vector-icons'
import * as Updates from 'expo-updates'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii, type } from '../lib/theme'

/** How long a restart waits for what is still being saved. */
const WAIT_MS = 5_000

/**
 * "A new version is ready. Restart": one tap, and the app starts again with it (lib/newVersion.ts says when). Never by
 * itself, and only on pages where nothing half-written can be open. `before`: what has to be saved first. `asHeading`: as
 * tall as a page's heading and in its place, where the page has no room for a line of its own.
 */
export function NewVersionLine({ before, style, asHeading = false }: { before?: () => Promise<unknown>; style?: StyleProp<ViewStyle>; asHeading?: boolean }) {
  const [restarting, setRestarting] = useState(false)
  async function restart() {
    if (restarting) return
    setRestarting(true)
    haptic.tap()
    await Promise.race([before?.(), new Promise((done) => setTimeout(done, WAIT_MS))]).catch(() => null)
    // Dark while it starts, like the app: Expo's own cover is white.
    await Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: colors.bg, spinner: { color: colors.lime }, fade: true } }).catch(() => setRestarting(false))
  }
  return (
    <Pressable
      onPress={restart}
      disabled={restarting}
      style={[!asHeading && styles.line, style]}
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      accessibilityLabel="A new version is ready. Restart"
    >
      {asHeading ? (
        <>
          <Text style={type.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>New version</Text>
          <Text style={[type.h1, { color: colors.lime }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{restarting ? 'Restarting…' : 'Restart'}</Text>
        </>
      ) : (
        <>
          <Ionicons name="sparkles-outline" size={18} color={colors.lime} />
          <Text style={styles.text}>A new version is ready.</Text>
          <Text style={styles.restart}>{restarting ? 'Restarting…' : 'Restart'}</Text>
        </>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, paddingHorizontal: 14, paddingVertical: 8 },
  text: { flex: 1, fontFamily: fonts.semi, color: colors.text, fontSize: 14 },
  restart: { fontFamily: fonts.bold, color: colors.lime, fontSize: 15 }
})
