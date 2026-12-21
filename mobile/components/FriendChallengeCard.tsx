import { useRouter } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import { colors, fonts, radii, type } from '../lib/theme'
import { Button, Card } from './ui'

// People's first card: the three-film friend challenge, with what the friend sees and what both get back.
export function FriendChallengeCard() {
  const router = useRouter()
  return (
    <Card style={styles.card}>
      <Text style={type.h3}>Send a friend challenge</Text>
      <Text style={type.small}>Pick three films you’ve rated and send a link on WhatsApp.</Text>
      <View style={styles.lines}>
        <Text style={type.small}>
          <Text style={styles.strong}>Your friend sees: </Text>
          the three posters and four answer buttons, in any browser. No app or account.
        </Text>
        <Text style={type.small}>
          <Text style={styles.strong}>You both get back: </Text>
          your answers side by side, and a film to watch next.
        </Text>
      </View>
      <Button title="Send a friend challenge" icon="share-outline" onPress={() => router.push('/friend-challenge')} />
    </Card>
  )
}

const styles = StyleSheet.create({
  card: { gap: 10, borderColor: 'rgba(255,113,91,0.5)', borderRadius: radii.lg },
  lines: { gap: 6 },
  strong: { fontFamily: fonts.semi, color: colors.text }
})
