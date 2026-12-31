import { View } from 'react-native'

/** Where a ticket tears. Drawn stroke by stroke: a dashed border comes out differently on each phone, or not at all. */
export function Perforation({ height }: { height: number }) {
  return (
    <View style={{ width: 2, height, justifyContent: 'space-between' }}>
      {Array.from({ length: Math.round(height / 8) }, (_, i) => <View key={i} style={{ width: 2, height: 4, backgroundColor: 'rgba(38,32,43,0.5)' }} />)}
    </View>
  )
}
