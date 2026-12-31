import Ionicons from '@expo/vector-icons/Ionicons'
import { StyleSheet, Text, View } from 'react-native'
import { reactionOf, type ReactionKey } from '../lib/reactions'
import { colors, fonts, radii } from '../lib/theme'

/** One answer as a small coloured pill: icon and words, so it reads without the colour too. */
export function ReactionPill({ reaction, who }: { reaction: ReactionKey; who?: string }) {
  const r = reactionOf(reaction)
  return (
    <View style={[styles.pill, { backgroundColor: r.color }]} accessibilityLabel={who ? `${who}: ${r.label}` : r.label}>
      <Ionicons name={r.icon} size={13} color={colors.onLime} />
      <Text style={styles.text} numberOfLines={1}>
        {r.label}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 4 },
  text: { fontFamily: fonts.semi, fontSize: 12, color: colors.onLime }
})
