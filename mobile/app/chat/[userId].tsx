import Ionicons from '@expo/vector-icons/Ionicons'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, AppState, FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ReportSheet } from '../../components/ReportSheet'
import { Avatar, KeyboardRoom, useKeyboardOpen } from '../../components/ui'
import { ApiError, apiFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { canSendChat, chatAccess, pollSince, slidOut, withEarlier, type ChatAccess } from '../../lib/chatState'
import { haptic } from '../../lib/haptics'
import { leave } from '../../lib/leave'
import { subscribeChatChannel } from '../../lib/realtime'
import { useScreenSize } from '../../lib/screenSize'
import { colors, fonts, radii, type } from '../../lib/theme'
import { scoreKnown } from '../../lib/matchScore'
import type { ChatMessage, TasteComparison } from '../../lib/types'

/** This close to the end still counts as being there. */
const END_ROOM = 120

type ChatPayload = {
  messages: ChatMessage[]
  introPending?: boolean
  waitingOnPeer?: boolean
  chatUnlocked?: boolean
  realtimeChannel?: string
  // A full page came back, so older messages may exist ("Show earlier").
  hasEarlier?: boolean
}

export default function ChatScreen() {
  // `draft` pre-fills the message box (e.g. a movie-night invite from the compare screen); nothing is sent until you tap send.
  const { userId, name, draft } = useLocalSearchParams<{ userId: string; name?: string; draft?: string }>()
  const { user } = useAuth()
  return <ChatConversation key={`${user?.id}:${userId}`} userId={userId} name={name} draft={typeof draft === 'string' ? draft : undefined} />
}

function ChatConversation({ userId, name, draft }: { userId: string; name?: string; draft?: string }) {
  const { user } = useAuth()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useScreenSize()
  const typing = useKeyboardOpen()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  // The latest page as last shown, read when it is fetched again (see slidOut).
  const latestRef = useRef<ChatMessage[]>([])
  useEffect(() => {
    latestRef.current = messages
  }, [messages])
  // Older pages loaded with "Show earlier", kept apart so a reload of the latest page doesn't drop them.
  const [earlier, setEarlier] = useState<ChatMessage[]>([])
  const [hasEarlier, setHasEarlier] = useState(false)
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const loadingEarlierRef = useRef(false)
  const earlierLoaded = useRef(false)
  // Prepending older messages changes the list's size: don't jump to the bottom for that.
  const keepScroll = useRef(false)
  // Whether the newest message is in sight. Someone who scrolled up to read stays there when a message arrives. Only going up
  // counts as leaving: the end also moves away by itself, while messages are drawn or arrive.
  const atEnd = useRef(true)
  const lastOffset = useRef(0)
  const tall = useRef({ list: 0, box: 0 })
  const [text, setText] = useState(() => (draft ? draft.slice(0, 1000) : ''))
  const [access, setAccess] = useState<ChatAccess>('loading')
  const [realtimeChannel, setRealtimeChannel] = useState<string | null>(null)
  const closed = access === 'closed'
  const [reporting, setReporting] = useState(false)
  const [starters, setStarters] = useState<string[]>([])
  const [peer, setPeer] = useState<TasteComparison | null>(null)
  const [sending, setSending] = useState(false)
  const [connectionError, setConnectionError] = useState<string | null>(null)
  const lastSyncRef = useRef<string | null>(null)
  const listRef = useRef<FlatList<ChatMessage>>(null)
  const sendingRef = useRef(false)
  const loadSequence = useRef(0)

  // `fromSync`: the message came from a poll, so later polls may start after it. A message we just sent
  // must not move that point: the other person's message written between the last poll and our send is
  // older than ours, and polls only ask for messages newer than the point.
  const mergeMessage = useCallback((msg: ChatMessage, fromSync = true) => {
    setMessages((current) => {
      if (current.some((m) => String(m.id) === String(msg.id))) {
        return current.map((m) => (String(m.id) === String(msg.id) ? { ...m, ...msg } : m))
      }
      return [...current, msg].sort((a, b) => a.created_at.localeCompare(b.created_at))
    })
    if (fromSync && (!lastSyncRef.current || msg.created_at > lastSyncRef.current)) lastSyncRef.current = msg.created_at
  }, [])

  const loadMessages = useCallback(
    async (since?: string | null) => {
      if (!userId || closed) return
      const request = ++loadSequence.current
      const query = since ? `?since=${encodeURIComponent(since)}` : ''
      let data: ChatPayload
      try {
        data = await apiFetch<ChatPayload>(`/messages/${encodeURIComponent(userId)}${query}`)
      } catch (err) {
        // 404: the match ended (blocked, unmatched or account deleted). Stop polling.
        if (err instanceof ApiError && err.status === 404) {
          setAccess('closed')
          return
        }
        setConnectionError('Could not load this conversation. Check your connection and try again.')
        return
      }

      setConnectionError(null)
      if (data.realtimeChannel) setRealtimeChannel(data.realtimeChannel)
      if (since && data.messages?.length) {
        for (const msg of data.messages) mergeMessage(msg)
      } else if (!since) {
        const next = data.messages || []
        // Messages that moved out of the latest page stay on screen in front of it.
        const moved = earlierLoaded.current ? slidOut(latestRef.current, next) : []
        if (moved.length) setEarlier((current) => withEarlier(current, moved))
        setMessages(next)
        if (!earlierLoaded.current) setHasEarlier(Boolean(data.hasEarlier))
        const latest = data.messages?.[data.messages.length - 1]?.created_at
        if (latest) lastSyncRef.current = latest
      }

      if (request === loadSequence.current) setAccess(current => current === 'closed' ? current : chatAccess(data))
      // Only mark read when something new arrived from the other person, not on every poll.
      const incoming = (data.messages || []).some((m) => m.from_user_id !== user?.id && !m.read_at)
      if (incoming) await apiFetch(`/messages/${encodeURIComponent(userId)}/read`, { method: 'POST' }).catch(() => null)
    },
    [userId, mergeMessage, closed, user?.id]
  )

  useEffect(() => {
    if (closed) return
    loadMessages().catch(() => null)
    const intervalMs = realtimeChannel ? 20000 : 5000
    const timer = setInterval(() => {
      loadMessages(pollSince(lastSyncRef.current)).catch(() => null)
    }, intervalMs)
    return () => clearInterval(timer)
  }, [loadMessages, realtimeChannel, closed])

  useEffect(() => {
    if (!realtimeChannel) return
    // Signals carry no content; fetch what changed through the authenticated API.
    return subscribeChatChannel(realtimeChannel, {
      onMessage: () => loadMessages(pollSince(lastSyncRef.current)).catch(() => null),
      onRead: () => loadMessages().catch(() => null)
    })
  }, [realtimeChannel, loadMessages])

  // Back in the app (a tapped notification, or the phone unlocked): get what arrived meanwhile at once, not at the next poll.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadMessages(pollSince(lastSyncRef.current)).catch(() => null)
    })
    return () => sub.remove()
  }, [loadMessages])

  useEffect(() => {
    if (!userId) return
    apiFetch<{ starters: string[] }>(`/messages/${encodeURIComponent(userId)}/starters`)
      .then((data) => setStarters(data.starters || []))
      .catch(() => null)
    apiFetch<TasteComparison>(`/friends/compare/${encodeURIComponent(userId)}`)
      .then(setPeer)
      .catch(() => null)
  }, [userId])

  const shown = withEarlier(earlier, messages)

  // The list's own scrollToEnd works out where the end is from an average message and forgets the room below it, so the last
  // message stood half behind the box. The scrolling view underneath knows its real end.
  const toEnd = () => {
    const view = listRef.current?.getScrollResponder() as { scrollToEnd?: (how: { animated: boolean }) => void } | null | undefined
    view?.scrollToEnd?.({ animated: false })
    // Where that is, at once: the phone may tell of our move and of the reader's own next one together.
    lastOffset.current = Math.max(0, tall.current.list - tall.current.box)
  }

  async function loadEarlier() {
    const oldest = shown[0]?.created_at
    if (!userId || !oldest || loadingEarlierRef.current) return
    loadingEarlierRef.current = true
    setLoadingEarlier(true)
    try {
      const data = await apiFetch<ChatPayload>(`/messages/${encodeURIComponent(userId)}?before=${encodeURIComponent(oldest)}`)
      earlierLoaded.current = true
      keepScroll.current = true
      setEarlier((current) => withEarlier(data.messages || [], current))
      setHasEarlier(Boolean(data.hasEarlier))
    } catch (err) {
      Alert.alert('Could not load earlier messages', err instanceof Error ? err.message : 'Try again')
    } finally {
      loadingEarlierRef.current = false
      setLoadingEarlier(false)
    }
  }

  const sentAny = messages.some((m) => m.from_user_id === user?.id)
  const peerName = peer?.person.name || name || 'Chat'
  const lastMine = [...messages].reverse().find((m) => m.from_user_id === user?.id)

  async function send() {
    if (!userId || !text.trim() || sendingRef.current || !canSendChat(access)) return
    sendingRef.current = true
    setSending(true)
    const sent = text
    try {
      const data = await apiFetch<{ message: ChatMessage }>('/messages', { method: 'POST', body: JSON.stringify({ toUserId: userId, text: sent }) })
      haptic.tap()
      atEnd.current = true // your own message is always shown
      mergeMessage(data.message, false)
      // Sending the first hello consumes the intro slot immediately, even if the follow-up fetch fails.
      if (access === 'intro') setAccess('waiting')
      // Keep anything typed while this one was sending.
      setText((current) => (current === sent ? '' : current))
      await loadMessages()
    } catch (err) {
      Alert.alert('Message not sent', err instanceof Error ? err.message : 'Try again')
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  function block() {
    Alert.alert(`Block ${peerName}?`, 'You will no longer see or message each other. They are not notified.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiFetch('/safety/block', { method: 'POST', body: JSON.stringify({ userId }) })
            leave(router, '/(tabs)/messages')
          } catch (err) {
            Alert.alert('Could not block', err instanceof Error ? err.message : 'Try again')
          }
        }
      }
    ])
  }

  // Android shows three choices at most and drops the rest, so a fourth one here cost "Cancel" and left no way
  // out but Report or Block. The taste match opens from their name at the top.
  function menu() {
    Alert.alert(
      peerName,
      undefined,
      [
        { text: 'Report', onPress: () => setReporting(true) },
        { text: 'Block', style: 'destructive', onPress: block },
        { text: 'Cancel', style: 'cancel' }
      ],
      { cancelable: true }
    )
  }

  // A film friend who isn't a match has no chat (only links can lead here): say so plainly.
  const friendOnly = peer?.isMatch === false
  const notice = closed
    ? friendOnly
      ? `Chats are for matches. You and ${peerName} are film friends: tap their name to compare taste.`
      : 'This conversation is no longer available.'
    : connectionError || (access === 'waiting'
      ? `Your hello is in. Chat opens when ${peerName} replies.`
      : access === 'intro'
        ? 'Say hi! Chat opens once you’ve both sent a hello.'
        : access === 'loading' ? 'Connecting to this conversation…' : null)

  return (
    <KeyboardRoom style={styles.screen}>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <Pressable
              style={styles.headerTitle}
              onPress={() => router.push({ pathname: '/compare/[userId]', params: { userId: String(userId), name: peerName } })}
              accessibilityRole="button"
              accessibilityLabel={`${peerName}, see taste match`}
            >
              <Avatar uri={peer?.person.photo_url} name={peerName} size={34} />
              {/* The room between the way back and the three dots. */}
              <View style={{ maxWidth: Math.max(80, width - 190) }}>
                <Text style={styles.headerName} numberOfLines={1}>{peerName}</Text>
                {peer && scoreKnown(peer) && <Text style={styles.headerScore}>{peer.score}% taste match</Text>}
              </View>
            </Pressable>
          ),
          headerRight: () =>
            closed ? null : (
              // Phones keep the button off the edge by themselves; in a browser it touched it.
              <Pressable onPress={menu} hitSlop={10} style={Platform.OS === 'web' ? styles.menuWeb : null} accessibilityRole="button" accessibilityLabel="More options">
                <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
              </Pressable>
            )
        }}
      />

      <FlatList
        ref={listRef}
        data={shown}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        onContentSizeChange={(_, height) => {
          tall.current.list = height
          if (keepScroll.current) {
            keepScroll.current = false
            return
          }
          if (atEnd.current) toEnd()
        }}
        // The keyboard takes room: the newest message stays in sight above it.
        onLayout={({ nativeEvent }) => {
          tall.current.box = nativeEvent.layout.height
          if (atEnd.current) toEnd()
        }}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          if (contentSize.height - layoutMeasurement.height - contentOffset.y < END_ROOM) atEnd.current = true
          else if (contentOffset.y < lastOffset.current) atEnd.current = false
          lastOffset.current = contentOffset.y
        }}
        scrollEventThrottle={64}
        ListHeaderComponent={
          hasEarlier && shown.length ? (
            <Pressable onPress={() => { void loadEarlier() }} disabled={loadingEarlier} style={styles.earlier} accessibilityRole="button" accessibilityLabel="Show earlier messages">
              <Text style={styles.earlierText}>{loadingEarlier ? 'Loading…' : 'Show earlier messages'}</Text>
            </Pressable>
          ) : peer && !messages.length && !closed && !friendOnly ? (
            <View style={styles.intro}>
              <Avatar uri={peer.person.photo_url} name={peerName} size={88} ring />
              <Text style={type.h2}>You matched with {peerName}</Text>
              <Text style={[type.small, { textAlign: 'center' }]}>
                {scoreKnown(peer)
                  ? `${peer.score}% taste match · ${peer.sharedCount} ${peer.sharedCount === 1 ? 'film' : 'films'} in common`
                  : 'Rate a few of the same films to see your taste match'}
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const mine = item.from_user_id === user?.id
          return (
            <View style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
              <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <Text style={[styles.bubbleText, mine && styles.mineText]}>{item.text}</Text>
              </View>
              {mine && item.id === lastMine?.id && item.read_at ? <Text style={styles.read}>Read</Text> : null}
            </View>
          )
        }}
      />

      {!!notice && (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{notice}</Text>
          {connectionError && !closed ? (
            <Pressable onPress={() => { void loadMessages() }} accessibilityRole="button" accessibilityLabel="Retry loading conversation">
              <Text style={[styles.noticeText, { color: colors.lime, marginTop: 8 }]}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {!closed && !sentAny && starters.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.startersScroll} contentContainerStyle={styles.starters} keyboardShouldPersistTaps="handled">
          {starters.map((idea) => (
            <Pressable key={idea} style={styles.starter} onPress={() => setText(idea)} accessibilityRole="button" accessibilityLabel={`Use: ${idea}`}>
              <Text style={styles.starterText}>{idea}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {!closed && (
        <View style={[styles.composer, { paddingBottom: (typing ? 0 : insets.bottom) + 10 }]}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder={sentAny ? 'Message' : 'Say hi…'}
            placeholderTextColor={colors.faint}
            maxLength={2000}
            multiline
            // Web renders a two-row textarea by default; native grows from one line on its own.
            {...(Platform.OS === 'web' ? { numberOfLines: 1 } : {})}
          />
          <Pressable
            onPress={send}
            disabled={!text.trim() || sending || !canSendChat(access)}
            style={[styles.send, (!text.trim() || sending || !canSendChat(access)) && { opacity: 0.4 }]}
            accessibilityRole="button"
            accessibilityLabel={sending ? 'Sending' : 'Send'}
          >
            {sending ? <ActivityIndicator size="small" color={colors.onLime} /> : <Ionicons name="arrow-up" size={22} color={colors.onLime} />}
          </Pressable>
        </View>
      )}

      <ReportSheet
        visible={reporting}
        userId={String(userId)}
        userName={peerName}
        onClose={() => setReporting(false)}
        onReported={(blocked) => {
          setReporting(false)
          if (blocked) leave(router, '/(tabs)/messages')
          else Alert.alert('Report submitted', 'Our team will review this conversation within 24 hours.')
        }}
      />
    </KeyboardRoom>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  headerTitle: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  menuWeb: { padding: 11, marginRight: 5 },
  headerName: { fontFamily: fonts.bold, color: colors.text, fontSize: 16 },
  headerScore: { fontFamily: fonts.semi, color: colors.lime, fontSize: 12 },
  list: { padding: 16, gap: 6, flexGrow: 1, justifyContent: 'flex-end' },
  intro: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  earlier: { alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, marginBottom: 8 },
  earlierText: { color: colors.lime, fontSize: 13 },
  bubbleRow: { alignItems: 'flex-start' },
  bubbleRowMine: { alignItems: 'flex-end' },
  bubble: { maxWidth: '80%', borderRadius: 22, paddingHorizontal: 14, paddingVertical: 10 },
  mine: { backgroundColor: colors.lime, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: colors.cardHigh, borderBottomLeftRadius: 6 },
  bubbleText: { color: colors.text, fontSize: 16, lineHeight: 21 },
  mineText: { color: colors.onLime },
  read: { color: colors.faint, fontSize: 11, marginTop: 3, marginRight: 4 },
  notice: { marginHorizontal: 16, marginBottom: 8, backgroundColor: 'rgba(255,113,91,0.08)', borderColor: 'rgba(255,113,91,0.3)', borderWidth: 1, borderRadius: radii.md, padding: 10 },
  noticeText: { color: colors.soft, fontSize: 13, textAlign: 'center' },
  // A ScrollView grows to fill free space by default; the starters row should only be as tall as its chips.
  startersScroll: { flexGrow: 0, flexShrink: 0 },
  starters: { gap: 8, paddingHorizontal: 16, paddingBottom: 10, alignItems: 'flex-start' },
  starter: { maxWidth: 260, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.lg, paddingHorizontal: 14, paddingVertical: 10 },
  starterText: { color: colors.text, fontSize: 14, lineHeight: 19 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  input: { flex: 1, maxHeight: 120, backgroundColor: colors.card, borderRadius: 22, borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 16, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }
})
