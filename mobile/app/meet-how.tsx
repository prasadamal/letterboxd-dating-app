import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import type { ComponentProps } from 'react'
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TasteProfileCard } from '../components/TasteProfileCard'
import { Button, Card, Notice, type IconName } from '../components/ui'
import { useAuth } from '../lib/auth'
import { meetState } from '../lib/meetState'
import { usePlatform } from '../lib/platform'
import { WEB_URL } from '../lib/profileOptions'
import { colors, type } from '../lib/theme'

const STEPS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'ticket', title: 'Rate films', body: 'Every film you rate makes your matches better. Today’s ten are a good start.' },
  { icon: 'sparkles', title: 'See why you match', body: 'Each person comes with a taste match and the films behind it.' },
  { icon: 'heart', title: 'Like each other, then chat', body: 'Chat opens only when you both say yes.' }
]

// Nobody real: what a card in the deck looks like.
const EXAMPLE: ComponentProps<typeof TasteProfileCard>['profile'] = {
  name: 'Meera',
  age: 26,
  city: 'Kochi',
  country: 'India',
  score: 87,
  scored: true,
  bio: '',
  avatar_url: null,
  photo_url: null,
  sharedCount: 22,
  sharedLoved: ['Before Sunrise', 'Parasite', 'Spirited Away'],
  sharedHated: ['The Notebook'],
  topFilms: [
    { id: 1, title: 'Before Sunrise', year: 1995, genres: ['Romance'] },
    { id: 11, title: 'Kumbalangi Nights', year: 2019, genres: ['Drama'] }
  ],
  hatedFilms: [
    { id: 8, title: 'The Notebook', year: 2004, genres: ['Romance'] },
    { id: 16, title: 'The Room', year: 2003, genres: ['Drama'] }
  ],
  sharedTopIds: [1],
  sharedBottomIds: [8],
  sharedPickCount: 2,
  reasons: ['You both can’t stand The Notebook', 'You both love Before Sunrise', 'You agree on 19 of 22 films'],
  prompts: [],
  personality: { key: 'gems', name: 'Hidden Gem Hunter', emoji: '💎', colors: ['#3A0CA3', '#4CC9F0'] },
  verification_status: undefined
}

// "See how it works" on the Meet people card.
export default function MeetHowScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const { platform } = usePlatform()
  const state = meetState(user, platform)
  const code = user?.referral_code
  const invite = () =>
    Share.share({ message: `Join me on TwoTickets: swipe films and see how our taste matches 🎬${code ? ` My code: ${code}` : ''} ${WEB_URL}` }).catch(() => null)
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]}>
      <Text style={type.h2} accessibilityRole="header">People who love the same films, closest taste first</Text>
      <Card style={{ gap: 14 }}>
        {STEPS.map(({ icon, title, body }) => (
          <View key={title} style={styles.step}>
            <View style={styles.dot}>
              <Ionicons name={icon} size={17} color={colors.lime} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.h3}>{title}</Text>
              <Text style={type.small}>{body}</Text>
            </View>
          </View>
        ))}
      </Card>
      <Text style={type.label}>What you’ll see (example)</Text>
      <TasteProfileCard profile={EXAMPLE} />
      {(state === 'join' || state === 'off') && <Button title="Count me in" icon="heart" onPress={() => router.push('/meet-setup')} />}
      {state === 'waiting' && <Notice tone="success" text="You’re in. Nobody sees you until Meet people opens." />}
      <Button title="Invite friends" icon="paper-plane-outline" variant="secondary" onPress={invite} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14 },
  step: { flexDirection: 'row', gap: 12 },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 113, 91, 0.14)' }
})
