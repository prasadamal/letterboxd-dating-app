import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Alert, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { ReportSheet } from '../components/ReportSheet'
import { Avatar, Button, Card, EmptyState, FavouritesChip, FormScroll, IconButton, MatchPill, PersonalityBadge, SectionTitle } from '../components/ui'
import { apiFetch } from '../lib/api'
import { friendCodeFrom } from '../lib/friendCode'
import { haptic } from '../lib/haptics'
import { WEB_URL } from '../lib/profileOptions'
import { colors, fonts, radii, type } from '../lib/theme'
import { scoreKnown } from '../lib/matchScore'
import { SMALL_PHONE, useScreenSize } from '../lib/screenSize'
import type { Friend, FriendRequest, FriendsAnswer } from '../lib/types'

// Film friends: compare taste with anyone (friends, family, people you'd never date). Works before dating opens.
// A code only asks: nobody sees the other's profile or match until they accept.
export default function FriendsScreen() {
  const router = useRouter()
  const small = useScreenSize().width < SMALL_PHONE
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [myCode, setMyCode] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [requests, setRequests] = useState<FriendRequest[]>([])
  const [sent, setSent] = useState(0)
  const [answering, setAnswering] = useState('')
  const [reporting, setReporting] = useState<FriendRequest | null>(null)
  const [adding, setAdding] = useState(false)
  // The keyboard's Done and the Add button can both land in the same moment: one request, not two.
  const addingRef = useRef(false)
  const answeringRef = useRef(false)

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<FriendsAnswer>('/friends')
      setFriends(data.friends || [])
      setRequests(data.requests || [])
      setSent(data.sent || 0)
      setMyCode(data.myCode)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load friends')
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  async function add() {
    if (!code.trim() || addingRef.current) return
    addingRef.current = true
    setAdding(true)
    setError('')
    setNotice('')
    try {
      const { status } = await apiFetch<{ status?: 'requested' | 'friends' }>('/friends', { method: 'POST', body: JSON.stringify({ code: code.trim() }) })
      setCode('')
      if (status === 'requested') setNotice('Request sent. You’ll see your match once they accept.')
      haptic.success()
      await load()
    } catch (err) {
      haptic.warning()
      setError(err instanceof Error ? err.message : 'Could not add friend')
    } finally {
      addingRef.current = false
      setAdding(false)
    }
  }

  async function answer(person: FriendRequest, accept: boolean) {
    if (answeringRef.current) return
    answeringRef.current = true
    setAnswering(person.id)
    try {
      await apiFetch(accept ? `/friends/${person.id}/accept` : `/friends/${person.id}`, { method: accept ? 'POST' : 'DELETE' })
      if (accept) haptic.success()
    } catch (err) {
      Alert.alert(accept ? `Could not accept ${person.name}` : 'That didn’t work', err instanceof Error ? err.message : 'Try again')
    }
    // Also after a failure: a request that was taken back disappears.
    await load()
    answeringRef.current = false
    setAnswering('')
  }

  function remove(friend: Friend) {
    Alert.alert(`Remove ${friend.name}?`, 'You will no longer see each other in Film friends.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiFetch(`/friends/${friend.id}`, { method: 'DELETE' })
            await load()
          } catch (err) {
            Alert.alert(`Could not remove ${friend.name}`, err instanceof Error ? err.message : 'Try again')
          }
        }
      }
    ])
  }

  return (
    <FormScroll style={styles.screen} contentContainerStyle={styles.content}>
      <Card style={styles.codeCard}>
        <Text style={type.label}>Your friend code</Text>
        <Text style={styles.code} selectable numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} accessibilityLabel={myCode ? `Your friend code: ${myCode.split('').join(' ')}` : 'Loading your friend code'}>
          {myCode || '········'}
        </Text>
        <Text style={type.small}>Friends ask with it. You see each other’s taste match once you accept.</Text>
        <Button
          title="Share my code"
          icon="share-social"
          disabled={!myCode}
          onPress={() => Share.share({ message: `Add me on TwoTickets with code ${myCode} and see how our film taste matches 🎬 ${WEB_URL}` }).catch(() => null)}
        />
      </Card>

      {requests.length > 0 && <SectionTitle title={`Wants to be film friends · ${requests.length}`} />}
      {requests.map((person) => (
        <View key={person.id} style={styles.request}>
          <View style={styles.requestHead}>
            <Avatar uri={person.photo_url} name={person.name} size={44} />
            <Text style={[styles.name, { flex: 1 }]} numberOfLines={2}>{person.name}</Text>
            <IconButton icon="flag-outline" size={40} color={colors.muted} accessibilityLabel={`Report or block ${person.name}`} onPress={() => setReporting(person)} />
          </View>
          <View style={styles.answers}>
            <Button title="Not now" size="md" variant="secondary" style={{ flex: 1 }} disabled={!!answering} accessibilityLabel={`Not now, ${person.name}`} onPress={() => answer(person, false)} />
            <Button title="Accept" size="md" style={{ flex: 1 }} loading={answering === person.id} disabled={!!answering} accessibilityLabel={`Accept ${person.name}`} onPress={() => answer(person, true)} />
          </View>
        </View>
      ))}

      <SectionTitle title="Add a friend" />
      <View style={styles.addRow}>
        <TextInput
          style={styles.input}
          value={code}
          onChangeText={(text) => setCode(friendCodeFrom(text))}
          placeholder="Their code"
          maxFontSizeMultiplier={1.5}
          placeholderTextColor={colors.faint}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={add}
        />
        <Button title="Add" size="md" loading={adding} disabled={!code.trim()} onPress={add} />
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {notice ? <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text> : sent > 0 && <Text style={type.small}>{sent === 1 ? 'One person hasn’t answered your request yet.' : `${sent} people haven’t answered your requests yet.`}</Text>}

      <SectionTitle title={friends?.length ? `Your film people · ${friends.length}` : 'Your film people'} />
      {friends && friends.length === 0 && (
        <EmptyState emoji="👯" title="No film friends yet" body="Share your code, or add someone's. Once you're friends you'll see your match %, the films you both love or can't stand, and films to watch together." />
      )}
      {(friends || []).map((friend) => (
        <Pressable
          key={friend.id}
          style={({ pressed }) => [styles.friend, pressed && { opacity: 0.85 }]}
          onPress={() => router.push({ pathname: '/compare/[userId]', params: { userId: friend.id, name: friend.name } })}
          onLongPress={() => remove(friend)}
          accessibilityRole="button"
          accessibilityLabel={`${friend.name}, ${scoreKnown(friend) ? `${friend.score}% match` : 'no match score yet'}. Long press to remove.`}
        >
          <Avatar uri={friend.photo_url} name={friend.name} size={54} />
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            {/* The match beside the name only (on a small phone beside the badge), so the rest has the whole width. */}
            <View style={styles.nameRow}>
              <Text style={[styles.name, { flex: 1, minWidth: 0 }]} numberOfLines={2}>{friend.name}</Text>
              {small ? null : <MatchPill score={scoreKnown(friend) ? friend.score : null} size="sm" />}
            </View>
            <View style={styles.badges}>
              <PersonalityBadge personality={friend.personality} size="sm" />
              {small ? <MatchPill score={scoreKnown(friend) ? friend.score : null} size="sm" /> : null}
            </View>
            <FavouritesChip count={friend.sharedPickCount ?? friend.sharedTopCount ?? 0} />
            <Text style={type.small}>
              {friend.sharedCount
                ? `${friend.sharedCount} ${friend.sharedCount === 1 ? 'film' : 'films'} in common`
                : scoreKnown(friend)
                  ? 'Rate a few of the same films for a surer match'
                  : 'Rate a few of the same films to see your match'}
              {friend.favorite ? ` · ❤ ${friend.favorite.title}` : ''}
            </Text>
          </View>
        </Pressable>
      ))}
      {!!friends?.length && <Text style={styles.hint}>Tap to compare · long-press to remove</Text>}
      {reporting && (
        <ReportSheet
          visible
          userId={reporting.id}
          userName={reporting.name}
          onClose={() => setReporting(null)}
          onReported={() => {
            setReporting(null)
            Alert.alert('Thanks for reporting', 'Our team reviews every report within 24 hours.')
            load()
          }}
        />
      )}
    </FormScroll>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  codeCard: { padding: 20, gap: 10, borderColor: 'rgba(255,113,91,0.35)' },
  code: { fontFamily: fonts.display, color: colors.lime, fontSize: 30, letterSpacing: 1.5 },
  addRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minWidth: 0, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.pill, color: colors.text, paddingHorizontal: 18, paddingVertical: 13, fontSize: 16 },
  error: { color: colors.red },
  notice: { color: colors.text },
  request: { gap: 12, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 12 },
  requestHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  answers: { flexDirection: 'row', gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 12 },
  name: { fontFamily: fonts.bold, color: colors.text, fontSize: 16 },
  hint: { color: colors.faint, fontSize: 12, textAlign: 'center' }
})
