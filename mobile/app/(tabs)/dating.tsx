import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChallengeFriend } from '../../components/ChallengeFriend'
import { FriendChallengeCard } from '../../components/FriendChallengeCard'
import { FriendRequestsCard } from '../../components/FriendRequestsCard'
import { MatchOverlay } from '../../components/MatchOverlay'
import { PeopleComingSoon } from '../../components/PeopleComingSoon'
import { ReportSheet } from '../../components/ReportSheet'
import { SwipeDatingCard } from '../../components/SwipeDatingCard'
import { Avatar, Button, Card, EmptyState, IconButton, Notice, ScreenHeader, TAB_BAR_SPACE } from '../../components/ui'
import { ApiError, apiFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { haptic } from '../../lib/haptics'
import { usePlatform } from '../../lib/platform'
import { colors, fonts, type } from '../../lib/theme'
import type { DatingProfile, Friend, FriendRequest, FriendsAnswer } from '../../lib/types'

type DeckMeta = { remainingInPool?: number; swipedCount?: number; regionOnly?: boolean }

// People: film friends for everyone, first; dates below for those who switch them on. Meeting new people
// shows "coming soon" until it opens.
export default function PeopleScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, refreshUser } = useAuth()
  const { platform } = usePlatform()
  const [profile, setProfile] = useState<DatingProfile | null>(null)
  const [meta, setMeta] = useState<DeckMeta | null>(null)
  const [blocker, setBlocker] = useState<'incomplete' | null>(null)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  // Good news ("Thanks for reporting"), said calmly above the profile; `message` is what went wrong.
  const [notice, setNotice] = useState('')
  const page = useRef<ScrollView>(null)
  const [reporting, setReporting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [match, setMatch] = useState<DatingProfile | null>(null)
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [requests, setRequests] = useState<FriendRequest[]>([])
  const [myCode, setMyCode] = useState<string | null>(null)

  const datingOn = user?.dating_enabled !== false
  const open = Boolean(platform?.datingLaunched)

  const load = useCallback(async () => {
    if (!datingOn || !open) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const data = await apiFetch<{ profile: DatingProfile | null; meta?: DeckMeta }>('/dating/deck')
      setProfile(data.profile)
      setMeta(data.meta || null)
      setBlocker(null)
      setMessage('')
      setNotice('')
    } catch (err) {
      setProfile(null)
      if (err instanceof ApiError && err.code === 'PROFILE_INCOMPLETE') setBlocker('incomplete')
      else setMessage(err instanceof Error ? err.message : 'Could not load profiles')
    } finally {
      setLoading(false)
    }
  }, [datingOn, open])

  // Film friends load on their own: a failure there never blocks dates, and vice versa.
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
    }, [load, loadFriends])
  )

  // One decision at a time: buttons and the drag gesture stay locked until the server answers.
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)

  async function swipe(action: 'like' | 'pass') {
    if (!profile || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    const current = profile
    try {
      const result = await apiFetch<{ matched?: boolean }>('/dating/swipe', {
        method: 'POST',
        body: JSON.stringify({ targetId: current.id, action })
      })
      if (result.matched) {
        haptic.success()
        setMatch(current)
      }
      await load()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not save that')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  // One undo per tap: a quick double tap used to undo the last two swipes.
  const undoingRef = useRef(false)
  async function undo() {
    if (undoingRef.current || savingRef.current) return
    undoingRef.current = true
    try {
      await apiFetch('/dating/undo', { method: 'POST' })
      await load()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Nothing to undo')
    } finally {
      undoingRef.current = false
    }
  }

  async function turnOnDating() {
    if (!user?.gender) {
      router.push('/settings')
      return
    }
    try {
      await apiFetch('/users/profile', { method: 'PUT', body: JSON.stringify({ datingEnabled: true }) })
      await refreshUser()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not switch it on')
    }
  }

  const header = (
    <ScreenHeader
      title="People"
      subtitle={
        open && datingOn && meta
          ? `${meta.remainingInPool ?? 0} ${meta.remainingInPool === 1 ? 'person' : 'people'} in your dates deck${platform?.regionOnly && platform.country ? ` · ${platform.country.name}` : ''}`
          : 'Find out whose taste fits yours.'
      }
      right={
        open && datingOn ? (
          <View style={styles.headerActions}>
            <IconButton icon="people-outline" size={40} accessibilityLabel="Film friends" onPress={() => router.push('/friends')} />
            <IconButton icon="arrow-undo" size={40} accessibilityLabel="Undo last swipe" onPress={undo} />
            <IconButton icon="options-outline" size={40} accessibilityLabel="Who you’d like to meet" onPress={() => router.push('/settings')} />
          </View>
        ) : undefined
      }
    />
  )

  const count = friends?.length ?? 0
  const friendsCard = (
    <>
      <FriendRequestsCard requests={requests} />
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
    </>
  )

  // Meeting new people isn't open yet: film friends work today, the rest is coming soon (for everyone,
  // whether or not they chose dates).
  if (!open) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 16 }}>
        {header}
        <View style={styles.body}>
          {/* Something useful today first: a challenge a friend can answer in any browser. */}
          <FriendChallengeCard />
          <ChallengeFriend longer />
          <Text style={styles.note}>No location or public profile needed to send either one.</Text>
          {friendsCard}
          <PeopleComingSoon compact code={myCode} />
        </View>
      </ScrollView>
    )
  }

  if (!datingOn) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 16 }}>
        {header}
        <View style={styles.body}>
          <FriendChallengeCard />
          <ChallengeFriend longer />
          {friendsCard}
          <Card>
            <Text style={type.h3}>🎟️ Someone special is off</Text>
            <Text style={type.small}>You&apos;re here for films and film friends. Switch it on anytime to meet people ranked by taste match.</Text>
            <Button title="Switch it on" icon="heart" variant="secondary" size="md" onPress={turnOnDating} style={styles.cta} />
            {!!message && <Text style={styles.error}>{message}</Text>}
          </Card>
        </View>
      </ScrollView>
    )
  }

  if (loading && !profile) {
    return (
      <View style={styles.screen}>
        {header}
        <ActivityIndicator color={colors.lime} size="large" style={{ marginTop: 80 }} />
      </View>
    )
  }

  if (blocker === 'incomplete') {
    return (
      <View style={styles.screen}>
        {header}
        <EmptyState emoji="📸" title="Add a photo to start matching" body="Your taste gets you in the door; a photo lets people say yes. It takes 10 seconds.">
          <Button title="Add a photo" icon="camera" onPress={() => router.push('/edit-profile')} style={styles.cta} />
        </EmptyState>
      </View>
    )
  }

  return (
    <View style={styles.screen}>
      <ScrollView ref={page} scrollEnabled={!dragging} contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 16 }}>
        {header}
        <View style={styles.body}>
          {!!notice && <Notice icon="checkmark-circle-outline" text={notice} />}
          {profile ? (
            <>
              <SwipeDatingCard
                key={profile.id}
                profile={profile}
                onSwipe={swipe}
                disabled={saving}
                onDragChange={setDragging}
                actions={
                  <>
                    <IconButton icon="close" size={68} color={colors.red} background={colors.card} accessibilityLabel={`Pass on ${profile.name}`} disabled={saving} onPress={() => swipe('pass')} />
                    <IconButton icon="heart" size={68} color={colors.onLime} background={colors.pink} border={colors.pink} accessibilityLabel={`Like ${profile.name}`} disabled={saving} onPress={() => swipe('like')} />
                  </>
                }
              />
              <Pressable onPress={() => setReporting(true)} accessibilityRole="button" style={styles.reportBtn}>
                <Text style={styles.reportText}>Report or block {profile.name}</Text>
              </Pressable>
            </>
          ) : (
            <EmptyState emoji="🍿" title="That's everyone for now" body={message || 'New people join every day. Play today\'s films while you wait: more ratings, better matches.'}>
              <Button title="Refresh" variant="secondary" icon="refresh" onPress={load} style={styles.cta} />
              <Button title="Undo last swipe" variant="ghost" onPress={undo} />
            </EmptyState>
          )}
          {!!message && profile && <Text style={styles.error}>{message}</Text>}
        </View>
      </ScrollView>

      {profile && (
        <ReportSheet
          visible={reporting}
          userId={profile.id}
          userName={profile.name}
          onClose={() => setReporting(false)}
          onReported={async (blocked) => {
            setReporting(false)
            if (blocked) await load()
            setNotice(blocked ? 'Thanks for reporting. You won’t see them again.' : 'Thanks. Our team will review this profile.')
            page.current?.scrollTo({ y: 0 })
          }}
        />
      )}

      <MatchOverlay
        match={match}
        me={user ? { name: user.name, photo_url: user.photo_url } : null}
        onClose={() => setMatch(null)}
        onChat={() => {
          const peer = match
          setMatch(null)
          if (peer) router.push({ pathname: '/chat/[userId]', params: { userId: peer.id, name: peer.name } })
        }}
      />
      <View style={{ height: insets.bottom }} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 16, gap: 14 },
  headerActions: { flexDirection: 'row', gap: 8, marginBottom: 2 },
  cta: { alignSelf: 'stretch', marginTop: 8 },
  friendsHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  faces: { flexDirection: 'row', marginTop: 10 },
  code: { fontFamily: fonts.semi, color: colors.lime, fontSize: 13, marginTop: 8, letterSpacing: 0.5 },
  reportBtn: { alignSelf: 'center', padding: 8 },
  reportText: { color: colors.muted, fontSize: 13, textDecorationLine: 'underline' },
  error: { color: colors.red, textAlign: 'center' },
  note: { color: colors.faint, fontSize: 12, textAlign: 'center' }
})
