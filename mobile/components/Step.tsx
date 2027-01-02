import Ionicons from '@expo/vector-icons/Ionicons'
import { StyleSheet, Text, View } from 'react-native'
import { colors, fonts, radii, type } from '../lib/theme'
import type { IconName } from './ui'

/** One numbered row of "how to do it", with the sign to look for. */
export function Step({ n, icon, text }: { n: number; icon: IconName; text: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.num}>
        <Text style={styles.numText}>{n}</Text>
      </View>
      <Text style={[type.small, styles.text]}>{text}</Text>
      <Ionicons name={icon} size={20} color={colors.soft} />
    </View>
  )
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.cardHigh, borderRadius: radii.md, paddingHorizontal: 12, paddingVertical: 10 },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.bold, fontSize: 12, color: colors.onLime },
  text: { flex: 1, color: colors.text }
})
