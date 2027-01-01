import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Button } from '../ui'
import { brand, fonts, radii } from '../../lib/theme'

/** How long the way back stays. Anything else done with the list ends it too. */
const WAIT_MS = 8000

// "Cold Storage is out. Undo": a wrong tap on the bin must not cost a film its place.
export function TakenOut({ title, onUndo, onGone }: { title: string; onUndo: () => void; onGone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onGone, WAIT_MS)
    return () => clearTimeout(timer)
  }, [title, onGone])
  return (
    <View style={styles.bar}>
      <Text style={styles.text} numberOfLines={2} accessibilityRole="alert">{title} is out.</Text>
      <Button title="Undo" variant="secondary" size="md" onPress={onUndo} accessibilityLabel={`Undo: put ${title} back`} />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: brand.cream, borderRadius: radii.md, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  text: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 20, color: brand.midnight }
})
