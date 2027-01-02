import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { ChallengeFriend } from '../../components/ChallengeFriend'
import { FilmListsRow } from '../../components/FilmListsRow'
import { FriendChallengeCard } from '../../components/FriendChallengeCard'
import { FriendRequestsCard } from '../../components/FriendRequestsCard'
import { MeetPeopleCard } from '../../components/MeetPeopleCard'
import { TopTenCard } from '../../components/topTen/TopTenCard'
import { Avatar, Card, IconButton, ScreenHeader, SectionTitle, TAB_BAR_SPACE } from '../../components/ui'
import { apiFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { haptic } from '../../lib/haptics'
import { hasMeetIdentity, meetState } from '../../lib/meetState'
import { usePlatform } from '../../lib/platform'
import { colors, fonts, type } from '../../lib/theme'
import { FILMS_2026 } from '../../lib/topTen/films2026'
import { keptGame, type Kept } from '../../lib/topTen/keep'
import type { Friend, FriendRequest, FriendsAnswer } from '../../lib/types'
import { deckLine, useMeetDeck } from '../../lib/useMeetDeck'
import { useTopOnTab } from '../../lib/useTopOnTab'

// People: Meet people first (the app's main feature, whether or not it has opened), then what you can do with
// friends today: the Top 10 game, challenges and film friends. The deck itself is app/meet.tsx, so this page looks
// the same before and after it opens.
export default function PeopleScreen() {
  const page = useTopOnTab()
  const router = useRouter()
  const { user, refreshUser } = useAuth()
  const { platform } = usePlatform()
  const state = meetState(user, platform)
  const open = state === 'open'
  const { profile, meta, needsPhoto, loading, message, load } = useMeetDeck(open)
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [requests, setRequests] = useState<FriendRequest[]>([])
  const [myCode, setMyCode] = useState<string | null>(null)
  const [topTen, setTopTen] = useState<Kept | null>(null)
  const [joinError, setJoinError] = useState('')

  // Film friends load on their own: a failure there never blocks Meet people, and vice versa.
  const loadFriends = useCallback(async () => {
    try {
      const data = await apiFetch<FriendsAnswer>('/friends')
      setFriends(data.friends || [])
      setRequests(data.requests || [])
      setMyCode(data.myCode || null)
    } catch {
      setFriends((current) => current ?? [])
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
      loadFriends()
      setTopTen(keptGame(FILMS_2026, ''))
    }, [load, loadFriends])
  )

  // Someone who already said who they are is counted in with one tap; everyone else says it first.
  const joiningRef = useRef(false)
  const [joining, setJoining] = useState(false)
  async function join() {
    if (!hasMeetIdentity(user)) {
      router.push('/meet-setup')
      return
    }
    if (joiningRef.current) return
    joiningRef.current = true
    setJoining(true)
    setJoinError('')
    try {
      await apiFetch('/users/profile', { method: 'PUT', body: JSON.stringify({ datingEnabled: true }) })
      await refreshUser()
      haptic.success()
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Could not switch it on')
    } finally {
      joiningRef.current = false
      setJoining(false)
    }
  }

  const count = friends?.length ?? 0
  return (
    <ScrollView ref={page} style={styles.screen} contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 16 }}>
      <ScreenHeader
        title="People"
        subtitle={(open && deckLine(meta, platform?.regionOnly ? platform.country?.name : null)) || 'Find out whose taste fits yours.'}
        right={open ? <IconButton icon="options-outline" size={40} accessibilityLabel="Who you’d like to meet" onPress={() => router.push('/meet-setup')} /> : undefined}
      />
      <View style={styles.body}>
        {/* Only where the server has them (FILM_LISTS, server/config/env.js). */}
        {platform?.filmLists ? <FilmListsRow edge={16} /> : null}
        <MeetPeopleCard
          state={state}
          me={user}
          where={platform?.datingCountries?.join(', ')}
          next={profile}
          loading={loading}
          needsPhoto={needsPhoto}
          message={open ? message : joinError}
          joining={joining}
          onJoin={join}
          onHow={() => router.push('/meet-how')}
          onOpen={() => router.push('/meet')}
          onPhoto={() => router.push('/edit-profile')}
          onRefresh={load}
        />
        {/* Someone is waiting for an answer: before anything to play. */}
        <FriendRequestsCard requests={requests} />

        <SectionTitle title="Play with friends" />
        <TopTenCard kept={topTen} onPress={() => router.push('/top10')} />
        <FriendChallengeCard />
        <ChallengeFriend longer />
        <Text style={styles.note}>No location or public profile needed to send either one.</Text>
        <Card onPress={() => router.push('/friends')}>
          <View style={styles.friendsHead}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.h3}>👯 Film friends{count ? ` · ${count}` : ''}</Text>
              <Text style={type.small}>
                {count ? 'See your taste match, films you both love, and what to watch together.' : 'Add friends with your code and see how your taste matches. Works today.'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color={colors.muted} />
          </View>
          {count > 0 && (
            <View style={styles.faces}>
              {(friends || []).slice(0, 6).map((friend, i) => (
                <View key={friend.id} style={{ marginLeft: i ? -10 : 0 }}>
                  <Avatar uri={friend.photo_url} name={friend.name} size={40} />
                </View>
              ))}
            </View>
          )}
          {myCode ? <Text style={styles.code}>Your code: {myCode}</Text> : null}
        </Card>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 16, gap: 14 },
  friendsHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  faces: { flexDirection: 'row', marginTop: 10 },
  code: { fontFamily: fonts.semi, color: colors.lime, fontSize: 13, marginTop: 8, letterSpacing: 0.5 },
  note: { color: colors.faint, fontSize: 12, textAlign: 'center' }
})
