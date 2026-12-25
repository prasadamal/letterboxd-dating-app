import { Stack, useFocusEffect, useRouter, Redirect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MatchOverlay } from '../components/MatchOverlay'
import { ReportSheet } from '../components/ReportSheet'
import { SwipeDatingCard } from '../components/SwipeDatingCard'
import { Button, EmptyState, IconButton, Notice, type IconName } from '../components/ui'
import { ApiError, apiFetch } from '../lib/api'
import { useAuth } from '../lib/auth'
import { haptic } from '../lib/haptics'
import { meetState } from '../lib/meetState'
import { usePlatform } from '../lib/platform'
import { colors, type } from '../lib/theme'
import type { DatingProfile } from '../lib/types'
import { deckLine, useMeetDeck } from '../lib/useMeetDeck'

// Meet people: one person at a time, opened from the first card on the People tab.
export default function MeetScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const { platform } = usePlatform()
  const open = meetState(user, platform) === 'open'
  const { profile, meta, needsPhoto, loading, message, setMessage, load } = useMeetDeck(open)
  // Said calmly above the profile ("Thanks for reporting"); `message` is what went wrong.
  const [notice, setNotice] = useState<{ text: string; icon?: IconName } | null>(null)
  const page = useRef<ScrollView>(null)
  const [reporting, setReporting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [match, setMatch] = useState<DatingProfile | null>(null)

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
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
      setNotice(null)
      await load()
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        // They can't be met any more: they left, paused, or changed who they'd like to meet. Another tap would only say
        // so again, so the next person comes up.
        await load()
        setNotice({ text: `${current.name} isn’t available any more.` })
        page.current?.scrollTo({ y: 0 })
      } else {
        setMessage(err instanceof Error ? err.message : 'Could not save that')
      }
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
      setNotice(null)
      await load()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Nothing to undo')
    } finally {
      undoingRef.current = false
    }
  }

  // Not known yet (a reload on the web), or not open for them: the People tab says where things stand.
  if (!platform || !user) return <View style={styles.screen}><ActivityIndicator color={colors.lime} size="large" style={styles.spinner} /></View>
  if (!open) return <Redirect href="/(tabs)/dating" />

  const country = platform.regionOnly && platform.country ? platform.country.name : null
  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerRight: () => (
            // Phones keep the buttons off the edge by themselves; in a browser they touched it.
            <View style={[styles.actions, Platform.OS === 'web' && styles.actionsWeb]}>
              <IconButton icon="arrow-undo" size={40} accessibilityLabel="Undo last swipe" onPress={undo} />
              <IconButton icon="options-outline" size={40} accessibilityLabel="Who you’d like to meet" onPress={() => router.push('/meet-setup')} />
            </View>
          )
        }}
      />
      <ScrollView ref={page} scrollEnabled={!dragging} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 28 }]}>
        {!!meta && !needsPhoto && <Text style={type.small}>{deckLine(meta, country)}</Text>}
        {notice && <Notice icon={notice.icon} text={notice.text} />}
        {loading && !profile ? (
          <ActivityIndicator color={colors.lime} size="large" style={styles.spinner} />
        ) : needsPhoto ? (
          <EmptyState emoji="📸" title="Add a photo to start matching" body="Your taste gets you in the door; a photo lets people say yes. It takes 10 seconds.">
            <Button title="Add a photo" icon="camera" onPress={() => router.push('/edit-profile')} style={styles.cta} />
          </EmptyState>
        ) : profile ? (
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
        {!!message && profile && <Text style={styles.error} accessibilityRole="alert">{message}</Text>}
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
            setNotice({ icon: 'checkmark-circle-outline', text: blocked ? 'Thanks for reporting. You won’t see them again.' : 'Thanks. Our team will review this profile.' })
            page.current?.scrollTo({ y: 0 })
          }}
        />
      )}

      <MatchOverlay
        match={match}
        me={{ name: user.name, photo_url: user.photo_url }}
        onClose={() => setMatch(null)}
        onChat={() => {
          const peer = match
          setMatch(null)
          if (peer) router.push({ pathname: '/chat/[userId]', params: { userId: peer.id, name: peer.name } })
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  spinner: { marginTop: 80 },
  body: { paddingHorizontal: 16, paddingTop: 4, gap: 14 },
  actions: { flexDirection: 'row', gap: 8 },
  actionsWeb: { marginRight: 16 },
  cta: { alignSelf: 'stretch', marginTop: 8 },
  reportBtn: { alignSelf: 'center', padding: 8 },
  reportText: { color: colors.muted, fontSize: 13, textDecorationLine: 'underline' },
  error: { color: colors.red, textAlign: 'center' }
})
