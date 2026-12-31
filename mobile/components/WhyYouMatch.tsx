import Ionicons from '@expo/vector-icons/Ionicons'
import { StyleSheet, Text, View } from 'react-native'
import { colors, fonts, radii } from '../lib/theme'
import { DrawnText, type IconName } from './ui'

type Props = {
  reasons: string[]
  // Only the strongest few (profile cards); the comparison screen shows them all.
  max?: number
  // Drawn on a card that already has a background: no outer ticket.
  bare?: boolean
  // The colour behind the ticket, for the notches bitten out of its edges.
  surface?: string
}

// Which icon goes with a reason the server wrote (server/lib/tasteMatch.js buildReasons).
export function reasonIcon(reason: string): IconName {
  if (/^Same two films you love most, and/.test(reason)) return 'ticket'
  if (/can.t stand|can stand|didn.t like .* either/i.test(reason)) return 'thumbs-down'
  if (/director/i.test(reason)) return 'videocam'
  if (/ film$|films$/.test(reason) && /^You both love an? /.test(reason)) return 'albums'
  if (/^Same two films|love most|one of (your|their) top two|both love/i.test(reason)) return 'heart'
  if (/ loved /i.test(reason)) return 'heart'
  if (/agree on/i.test(reason)) return 'checkmark-done'
  return 'sparkles'
}

// "Why you match": the reasons behind a match %, shared picks first, on a ticket stub (TwoTickets' own shape).
export function WhyYouMatch({ reasons, max = 5, bare = false, surface = colors.card }: Props) {
  const shown = reasons.slice(0, max)
  if (!shown.length) return null
  const body = (
    <View style={styles.list}>
      {shown.map((reason, index) => (
        <View key={reason} style={styles.reason}>
          <View style={[styles.iconWrap, index === 0 && styles.iconWrapFirst]}>
            <Ionicons name={reasonIcon(reason)} size={14} color={index === 0 ? colors.onLime : colors.lime} />
          </View>
          <Text style={[styles.text, index === 0 && styles.textFirst]}>{reason}</Text>
        </View>
      ))}
    </View>
  )
  if (bare) return body
  return (
    <View style={styles.ticket} accessibilityLabel={`Why you match: ${shown.join('. ')}`}>
      <View style={styles.head}>
        <Text style={styles.label}>WHY YOU MATCH</Text>
        <DrawnText style={styles.admit}>ADMIT TWO</DrawnText>
      </View>
      <View style={styles.perforation}>
        <View style={[styles.notch, styles.notchLeft, { backgroundColor: surface }]} />
        <View style={styles.dashes} />
        <View style={[styles.notch, styles.notchRight, { backgroundColor: surface }]} />
      </View>
      {body}
    </View>
  )
}

const NOTCH = 18

const styles = StyleSheet.create({
  ticket: { backgroundColor: colors.cardHigh, borderRadius: radii.md, paddingVertical: 14, paddingHorizontal: 16, gap: 10, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  label: { flexShrink: 1, fontFamily: fonts.semi, color: colors.lime, fontSize: 11, letterSpacing: 1.4 },
  admit: { fontFamily: fonts.semi, color: colors.faint, fontSize: 10, letterSpacing: 1.6 },
  perforation: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -16, height: NOTCH },
  // Half-circle bites out of each edge, the colour of what the ticket sits on.
  notch: { width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2 },
  notchLeft: { marginLeft: -NOTCH / 2 },
  notchRight: { marginRight: -NOTCH / 2 },
  dashes: { flex: 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.borderStrong, marginHorizontal: 6 },
  list: { gap: 9 },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconWrap: { width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(255, 113, 91, 0.14)', alignItems: 'center', justifyContent: 'center' },
  iconWrapFirst: { backgroundColor: colors.lime },
  text: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 19, color: colors.soft },
  textFirst: { fontFamily: fonts.bodySemi, color: colors.text }
})
