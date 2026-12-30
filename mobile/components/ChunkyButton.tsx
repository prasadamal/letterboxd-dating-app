import Ionicons from '@expo/vector-icons/Ionicons'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { haptic } from '../lib/haptics'
import { colors, fonts } from '../lib/theme'

// The welcome screen's chunky button, which physically presses down: the top layer drops onto its darker base.
export function ChunkyButton({ title, icon, loading = false, disabled = false, onPress }: { title: string; icon?: keyof typeof Ionicons.glyphMap; loading?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      aria-busy={loading}
      disabled={loading || disabled}
      onPress={() => {
        haptic.tap()
        onPress()
      }}
      style={[styles.base, disabled && styles.disabled]}
    >
      {({ pressed }) => (
        <View style={[styles.top, { transform: [{ translateY: pressed || loading ? 0 : -6 }] }]}>
          {loading ? (
            <ActivityIndicator color={colors.onLime} />
          ) : (
            <>
              {icon && <Ionicons name={icon} size={22} color={colors.onLime} />}
              <Text style={styles.text} numberOfLines={1} adjustsFontSizeToFit>
                {title}
              </Text>
            </>
          )}
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: { height: 60, borderRadius: 22, backgroundColor: '#B9442F', marginTop: 6 },
  disabled: { opacity: 0.45 },
  top: { height: 60, borderRadius: 22, paddingHorizontal: 16, flexDirection: 'row', gap: 10, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  text: { flexShrink: 1, fontFamily: fonts.fun, fontSize: 21, color: colors.onLime }
})
