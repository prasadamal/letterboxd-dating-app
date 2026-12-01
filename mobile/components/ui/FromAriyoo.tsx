import { Image, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { brand, colors, fonts } from '../../lib/theme'

// "from Ariyoo": TwoTickets is made by Ariyoo, the company behind Wayfare and the Ariyoo app.
export function FromAriyoo({ style }: { style?: ViewStyle }) {
  return (
    <View style={[styles.row, style]} accessible accessibilityLabel="TwoTickets is from Ariyoo">
      <Text style={styles.from}>from</Text>
      <View style={styles.tile}>
        <Image source={require('../../assets/ariyoo-logo.png')} style={styles.logo} />
      </View>
      <Text style={styles.name}>Ariyoo</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  from: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  tile: { width: 22, height: 22, borderRadius: 6, backgroundColor: brand.cream, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 16, height: 16 },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.text, letterSpacing: -0.1 }
})
