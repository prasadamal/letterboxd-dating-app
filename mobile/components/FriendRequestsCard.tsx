import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { StyleSheet, Text, View } from 'react-native'
import { colors, type } from '../lib/theme'
import type { FriendRequest } from '../lib/types'
import { Card } from './ui'

/** Someone is waiting for an answer: opens Film friends, where they can be accepted or turned down. */
export function FriendRequestsCard({ requests }: { requests: FriendRequest[] }) {
  const router = useRouter()
  if (!requests.length) return null
  return (
    <Card onPress={() => router.push('/friends')} style={styles.row}>
      <Ionicons name="person-add" size={22} color={colors.lime} />
      <View style={{ flex: 1 }}>
        <Text style={type.h3}>{requests.length === 1 ? `${requests[0].name} wants to be film friends` : `${requests.length} people want to be film friends`}</Text>
        <Text style={type.small}>Open to accept, or say not now.</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Card>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 }
})
