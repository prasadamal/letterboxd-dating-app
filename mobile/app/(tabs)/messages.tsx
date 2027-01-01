import { LinearGradient } from 'expo-linear-gradient'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { TasteProfileCard } from '../../components/TasteProfileCard'
import { Avatar, Button, Card, DrawnText, EmptyState, ScreenHeader, SectionTitle, TAB_BAR_SPACE, Tag } from '../../components/ui'
import { RefreshControl } from '../../components/ui/PullToRefresh'
import { ApiError, apiFetch } from '../../lib/api'
import { inboxNotice, likesClosed, nextInbox, type InboxView } from '../../lib/inboxState'
import { shortTime } from '../../lib/format'
import { haptic } from '../../lib/haptics'
import { colors, fonts, radii, type } from '../../lib/theme'
import type { ConversationPreview, LikesYou, Match } from '../../lib/types'
import { useTopOnTab } from '../../lib/useTopOnTab'

// Chats: who likes you, new matches waiting for a hello, and conversations (newest activity first).
export default function ChatsScreen() {
  const page = useTopOnTab()
  const router = useRouter()
  const [inbox, setInbox] = useState<InboxView<ConversationPreview>>({ items: null, failed: false })
  const [likes, setLikes] = useState<LikesYou | null>(null)
  const [likesFailed, setLikesFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const conversations = inbox.items

  // A failed request keeps what was already on screen and shows Retry; it never looks like "no matches".
  const load = useCallback(async () => {
    const [convos, likesYou] = await Promise.all([
      apiFetch<{ conversations: ConversationPreview[] }>('/messages/conversations')
        .then((r) => ({ ok: true as const, items: r.conversations || [] }))
        .catch(() => ({ ok: false as const })),
      apiFetch<LikesYou>('/dating/likes-you')
        .then((r) => ({ ok: true as const, r }))
        // Before dates open nobody can like you yet: that's zero likes, not a failed load.
        .catch((err) => (err instanceof ApiError && likesClosed(err.code) ? { ok: true as const, r: { count: 0, plus: false, profiles: [] } } : { ok: false as const }))
    ])
    setInbox((prev) => nextInbox(prev, convos))
    if (likesYou.ok) setLikes(likesYou.r)
    setLikesFailed(!likesYou.ok)
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  // One like per tap: a quick double tap used to send it twice.
  const liking = useRef(false)
  async function likeBack(profile: Match) {
    if (liking.current) return
    liking.current = true
    try {
      const result = await apiFetch<{ matched: boolean }>('/dating/swipe', { method: 'POST', body: JSON.stringify({ targetId: profile.id, action: 'like' }) })
      if (result.matched) haptic.success()
      await load()
      if (result.matched) router.push({ pathname: '/chat/[userId]', params: { userId: profile.id, name: profile.name } })
    } catch (err) {
      Alert.alert('Could not like back', err instanceof Error ? err.message : 'Try again')
    } finally {
      liking.current = false
    }
  }

  const open = (peer: ConversationPreview['peer']) => router.push({ pathname: '/chat/[userId]', params: { userId: peer.id, name: peer.name } })
  const fresh = (conversations || []).filter((c) => !c.lastMessage)
  const threads = (conversations || []).filter((c) => c.lastMessage)
  const notice = inboxNotice(inbox, likes?.count ?? 0, likesFailed)

  return (
    <ScrollView
      ref={page}
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 16 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.lime}
          onRefresh={async () => {
            setRefreshing(true)
            await load()
            setRefreshing(false)
          }}
        />
      }
    >
      <ScreenHeader title="Chats" />
      <View style={styles.body}>
        {!!likes?.count && (
          <Card style={styles.likesCard}>
            <View style={styles.likesHead}>
              {!likes.plus && (
                <View style={styles.blurFaces}>
                  {[0, 1, 2].slice(0, Math.min(3, likes.count)).map((i) => (
                    <LinearGradient key={i} colors={i % 2 ? ['#AC9BEE', '#AC9BEE'] : ['#FF715B', '#FF9F5B']} style={[styles.blurFace, { marginLeft: i ? -14 : 0 }]}>
                      <Text style={styles.blurFaceText}>?</Text>
                    </LinearGradient>
                  ))}
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={type.h3}>
                  {likes.count} {likes.count === 1 ? 'person likes' : 'people like'} you
                </Text>
                <Text style={type.small}>
                  {likes.plus ? 'Like them back to match.' : 'Keep swiping in People to find your mutual matches.'}
                </Text>
              </View>
            </View>
            {likes.plus &&
              likes.profiles.map((profile) => (
                <View key={profile.id} style={styles.likeRow}>
                  <TasteProfileCard profile={profile} compact />
                  <Button title="Like back" icon="heart" variant="love" size="md" onPress={() => likeBack(profile)} />
                </View>
              ))}
          </Card>
        )}

        {fresh.length > 0 && (
          <>
            <SectionTitle title="New matches" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.freshRow} style={styles.freshScroll}>
              {fresh.map((c) => (
                <Pressable key={String(c.matchId)} onPress={() => open(c.peer)} style={styles.freshItem} accessibilityRole="button" accessibilityLabel={`Say hi to ${c.peer.name}`}>
                  <Avatar uri={c.peer.avatar_url} name={c.peer.name} size={72} ring />
                  <Text style={styles.freshName} numberOfLines={1} maxFontSizeMultiplier={1.3}>{c.peer.name}</Text>
                  <Text style={styles.freshScore}>{Math.round(c.compatibility)}%</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}

        {threads.length > 0 && <SectionTitle title="Messages" />}
        {threads.map((c) => {
          const unread = (c.unread ?? 0) > 0
          const yourTurn = !c.chatUnlocked && c.lastMessage && !c.lastMessage.fromSelf
          return (
            <Pressable key={String(c.matchId)} onPress={() => open(c.peer)} style={({ pressed }) => [styles.thread, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`Chat with ${c.peer.name}${unread ? `, ${c.unread} unread` : ''}`}>
              <Avatar uri={c.peer.avatar_url} name={c.peer.name} size={56} />
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.threadTop}>
                  <Text style={styles.threadName} numberOfLines={1}>{c.peer.name}</Text>
                  <Text style={styles.threadTime}>{shortTime(c.lastMessage?.at)}</Text>
                </View>
                <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
                  {c.lastMessage?.fromSelf ? 'You: ' : ''}
                  {c.lastMessage?.text}
                </Text>
                {yourTurn && <Tag label="Your turn: say hi back" tone="lime" />}
              </View>
              {unread ? (
                <View style={styles.unread}>
                  <DrawnText style={styles.unreadText}>{c.unread}</DrawnText>
                </View>
              ) : (
                <Text style={styles.score}>{Math.round(c.compatibility)}%</Text>
              )}
            </Pressable>
          )
        })}

        {notice === 'error' && (
          <Card style={styles.errorCard}>
            <Text style={styles.errorTitle}>Couldn’t refresh chats</Text>
            <Text style={styles.errorBody}>
              {conversations?.length ? 'Showing your chats from the last time they loaded.' : 'Check your connection and try again. Your matches are safe.'}
            </Text>
            <Button title="Retry" icon="refresh" onPress={() => { void load() }} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
          </Card>
        )}

        {notice === 'empty' && (
          <EmptyState emoji="💌" title="No chats yet" body="Like people in People. When it's mutual, they show up here and you can say hi.">
            <Button title="Go to People" icon="people" onPress={() => router.push('/(tabs)/dating')} style={{ alignSelf: 'stretch', marginTop: 8 }} />
          </EmptyState>
        )}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  errorCard: { borderColor: 'rgba(255,138,61,0.5)', backgroundColor: 'rgba(255,138,61,0.08)' },
  errorTitle: { fontFamily: fonts.display, color: colors.text, fontSize: 17 },
  errorBody: { color: colors.muted, marginTop: 4, lineHeight: 20 },
  body: { paddingHorizontal: 16, gap: 12 },
  likesCard: { borderColor: 'rgba(255,113,91,0.45)', backgroundColor: 'rgba(255,113,91,0.08)' },
  likesHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  blurFaces: { flexDirection: 'row' },
  blurFace: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.card },
  blurFaceText: { fontFamily: fonts.display, color: '#fff', fontSize: 20 },
  likeRow: { gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  freshScroll: { marginHorizontal: -16 },
  freshRow: { gap: 14, paddingHorizontal: 16 },
  freshItem: { alignItems: 'center', gap: 4, width: 78 },
  freshName: { fontFamily: fonts.bold, color: colors.text, fontSize: 13, maxWidth: 76 },
  freshScore: { fontFamily: fonts.semi, color: colors.lime, fontSize: 12 },
  thread: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 12 },
  threadTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  threadName: { flex: 1, fontFamily: fonts.bold, color: colors.text, fontSize: 16 },
  threadTime: { color: colors.faint, fontSize: 12 },
  preview: { color: colors.muted, fontSize: 14 },
  previewUnread: { color: colors.text, fontFamily: fonts.bodySemi },
  unread: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  unreadText: { fontFamily: fonts.bold, color: colors.onLime, fontSize: 12 },
  score: { fontFamily: fonts.bold, color: colors.faint, fontSize: 13 }
})
