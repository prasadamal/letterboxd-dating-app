import { Ionicons } from '@expo/vector-icons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TasteDnaCard, TasteStatsCard } from '../../components/TasteStatsCard'
import { HotTakesCard } from '../../components/HotTakesCard'
import { currentPicks } from '../../components/FilmPicksPicker'
import { FilmPicksRow, HATED_PICKS, LOVED_PICKS } from '../../components/FilmPicksRow'
import { Avatar, Button, Card, IconButton, Notice, PersonalityCard, SectionTitle, StatTile, TAB_BAR_SPACE } from '../../components/ui'
import { apiFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { WEB_URL, genderLabel } from '../../lib/profileOptions'
import { colors, fonts, radii, type } from '../../lib/theme'
import type { TasteStats } from '../../lib/types'

// Your profile as others see it (plus your stats). Editing and settings live on their own screens.
export default function YouScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, refreshUser } = useAuth()
  const [stats, setStats] = useState<TasteStats | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  // Stops a double tap from opening two confirmations or two share sheets.
  const sharing = useRef(false)

  const load = useCallback(async () => {
    const data = await apiFetch<{ stats: TasteStats }>('/users/taste-stats').catch(() => null)
    if (data) setStats(data.stats)
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  if (!user) return null

  async function setCardPublic(isPublic: boolean) {
    await apiFetch('/users/taste-card', { method: 'PUT', body: JSON.stringify({ public: isPublic }) })
    await refreshUser()
  }

  async function openShareSheet(code: string) {
    const url = `${WEB_URL}/card/?code=${code}`
    const label = stats?.personality?.ready ? `I'm a ${stats.personality.emoji} ${stats.personality.name} on TwoTickets.` : "Here's my film taste on TwoTickets."
    await Share.share({ message: `${label} How well does yours match? ${url}`, url })
  }

  // A private card is made public only after the member says yes here, never just by opening the share sheet.
  async function shareTasteCard() {
    const code = user?.referral_code
    if (!code || sharing.current) return
    sharing.current = true
    try {
      if (user.taste_card_public) {
        await openShareSheet(code)
        return
      }
      const yes = await new Promise<boolean>((resolve) =>
        Alert.alert(
          'Make your taste card public?',
          'Anyone with the link will see your first name, film personality, picks, a few films you liked and your top genres. Never your photo, age, place or contact details. You can make it private again here or in Settings.',
          [
            { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Make public & share', onPress: () => resolve(true) }
          ],
          { cancelable: true, onDismiss: () => resolve(false) }
        )
      )
      if (!yes) return
      await setCardPublic(true)
      await openShareSheet(code)
    } catch (err) {
      Alert.alert('Could not share', err instanceof Error ? err.message : 'Try again')
    } finally {
      sharing.current = false
    }
  }

  async function makeCardPrivate() {
    if (sharing.current) return
    sharing.current = true
    try {
      await setCardPublic(false)
    } catch (err) {
      Alert.alert('Could not update', err instanceof Error ? err.message : 'Try again')
    } finally {
      sharing.current = false
    }
  }

  const picks = currentPicks(user)
  const pickCount = picks.loved.length + picks.hated.length
  const picksLeft = LOVED_PICKS + HATED_PICKS - pickCount
  const place = [user.country || user.city, user.age ? String(user.age) : '', genderLabel(user.gender)].filter(Boolean).join(' · ')
  const personality = stats?.personality

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.lime}
          onRefresh={async () => {
            setRefreshing(true)
            await Promise.all([load(), refreshUser().catch(() => null)])
            setRefreshing(false)
          }}
        />
      }
    >
      <View style={styles.topBar}>
        <Text style={type.h1}>You</Text>
        <View style={styles.topActions}>
          <IconButton icon="create-outline" size={42} accessibilityLabel="Edit profile" onPress={() => router.push('/edit-profile')} />
          <IconButton icon="settings-outline" size={42} accessibilityLabel="Settings" onPress={() => router.push('/settings')} />
        </View>
      </View>

      <View style={styles.hero}>
        <Pressable onPress={() => router.push('/edit-profile')} accessibilityRole="button" accessibilityLabel="Change photo">
          <Avatar uri={user.photo_url} name={user.name} size={116} ring />
          {!user.photo_url && (
            <View style={styles.addPhoto}>
              <Ionicons name="camera" size={16} color={colors.onLime} />
            </View>
          )}
        </Pressable>
        <Text style={[type.h1, { textAlign: 'center' }]}>{user.name}</Text>
        {!!place && <Text style={type.small}>{place}</Text>}
      </View>

      {personality && <PersonalityCard personality={personality} />}

      <View style={styles.shareRow}>
        <Button title="Share my taste card" icon="share-social" onPress={shareTasteCard} style={{ flex: 1 }} disabled={!user.referral_code} />
      </View>
      <View style={styles.cardStatus}>
        <Ionicons name={user.taste_card_public ? 'globe-outline' : 'lock-closed-outline'} size={14} color={colors.muted} />
        <Text style={[type.small, { flexShrink: 1 }]}>
          {user.taste_card_public ? 'Your taste card is public: anyone with the link can see it.' : 'Your taste card is private until you share it.'}
        </Text>
        {user.taste_card_public && (
          <Pressable onPress={makeCardPrivate} hitSlop={10} accessibilityRole="button" accessibilityLabel="Make your taste card private">
            <Text style={styles.cardStatusAction}>Make private</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.tiles}>
        <StatTile value={stats?.liked ?? '–'} label="Liked" color={colors.pink} />
        <StatTile value={stats?.disliked ?? '–'} label="Passed" />
        <StatTile value={stats?.notSeen ?? '–'} label="Not seen" />
        <StatTile value={user.streak?.best ?? 0} label="Best 🔥" color={colors.orange} />
      </View>

      <SectionTitle title="Your picks" action={pickCount ? 'Change' : undefined} onAction={() => router.push('/edit-profile')} />
      {pickCount ? (
        <Card onPress={() => router.push('/edit-profile')}>
          <FilmPicksRow loved={picks.loved} hated={picks.hated} />
          <Text style={type.small}>Shown on your card. Shared picks count most in every match, loved or hated.</Text>
        </Card>
      ) : (
        <Card onPress={() => router.push('/edit-profile')}>
          <Text style={type.h3}>🎟️ Two you love, two you can&apos;t stand</Text>
          <Text style={type.small}>
            Pick the two films you love most and the two you can&apos;t stand. People who share them, either way, are shown to you first.
          </Text>
        </Card>
      )}
      {pickCount > 0 && picksLeft > 0 && (
        <Notice
          tone="brand"
          text={
            picks.hated.length < HATED_PICKS
              ? 'Add a film you can’t stand: hating the same film says as much as loving one.'
              : `Add ${picksLeft === 1 ? 'one more film' : `${picksLeft} more films`} you love: each pick you share with someone lifts your match.`
          }
          action="Add"
          onAction={() => router.push('/edit-profile')}
        />
      )}

      <SectionTitle title="Film prompts" action="Edit" onAction={() => router.push('/edit-profile')} />
      {user.prompts?.length ? (
        user.prompts.map((prompt) => (
          <View key={prompt.key} style={styles.prompt}>
            <Text style={styles.promptQuestion}>{prompt.question}</Text>
            <Text style={styles.promptAnswer}>{prompt.answer}</Text>
          </View>
        ))
      ) : (
        <Card onPress={() => router.push('/edit-profile')}>
          <Text style={type.h3}>💬 Add a film prompt</Text>
          <Text style={type.small}>“A film I will defend forever…” Prompts start the best conversations.</Text>
        </Card>
      )}

      <SectionTitle title="Your hot takes" />
      <HotTakesCard hotTakes={stats?.hotTakes} />

      <SectionTitle title="Your taste in numbers" />
      <TasteDnaCard dna={stats?.dna} />
      <TasteStatsCard stats={stats} />

      <Card onPress={() => router.push('/diary')} style={styles.row}>
        <Ionicons name="book" size={22} color={colors.lime} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>Film diary</Text>
          <Text style={type.small}>Every film you watch, with the date, stars and a note</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </Card>

      <Card onPress={() => router.push('/friends')} style={styles.row}>
        <Ionicons name="people" size={22} color={colors.lime} />
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>Film friends</Text>
          <Text style={type.small}>Compare taste and find films to watch together</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
      </Card>

      {user.plus?.active ? (
        <Card style={[styles.row, styles.plus]}>
          <Text style={styles.plusEmoji}>⭐</Text>
          <View style={{ flex: 1 }}>
            <Text style={type.h3}>TwoTickets Plus</Text>
            <Text style={type.small}>Active{user.plus.until ? ` until ${new Date(user.plus.until).toLocaleDateString()}` : ''}</Text>
          </View>
        </Card>
      ) : null}
      <View style={{ height: 24 }} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  cardStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'wrap', marginTop: -4 },
  cardStatusAction: { fontFamily: fonts.semi, fontSize: 13, color: colors.lime },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, gap: 14, paddingBottom: TAB_BAR_SPACE },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topActions: { flexDirection: 'row', gap: 8 },
  hero: { alignItems: 'center', gap: 8, marginTop: 4 },
  addPhoto: { position: 'absolute', right: 2, bottom: 2, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.bg },
  shareRow: { flexDirection: 'row', gap: 10 },
  tiles: { flexDirection: 'row', gap: 8 },
  prompt: { backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 6 },
  promptQuestion: { fontFamily: fonts.semi, color: colors.lime, fontSize: 13 },
  promptAnswer: { fontFamily: fonts.display, color: colors.text, fontSize: 22, lineHeight: 26, letterSpacing: -0.4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  plus: { borderColor: 'rgba(255,210,63,0.4)' },
  plusEmoji: { fontSize: 24 }
})
