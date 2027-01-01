import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LevelCard } from '../../components/FilmLevel'
import { MonthCard } from '../../components/MonthInFilms'
import { StampShelf } from '../../components/Stamps'
import { PersonalityStoryCard, ShareCardSheet } from '../../components/StoryCards'
import { TasteStatsCard } from '../../components/TasteStatsCard'
import { HotTakesCard } from '../../components/HotTakesCard'
import { PerfectShelf } from '../../components/PerfectShelf'
import { currentPicks } from '../../components/FilmPicksPicker'
import { FilmPicksRow, HATED_PICKS, LOVED_PICKS } from '../../components/FilmPicksRow'
import { Avatar, Button, Card, IconButton, Notice, PersonalityCard, SectionTitle, StatTile, TAB_BAR_SPACE } from '../../components/ui'
import { RefreshControl } from '../../components/ui/PullToRefresh'
import { apiFetch } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { haptic } from '../../lib/haptics'
import { personalityStory, personalityStoryText } from '../../lib/personality'
import { WEB_URL, genderLabel } from '../../lib/profileOptions'
import { confirmMakePublic } from '../../lib/tasteCardConsent'
import { colors, fonts, radii, type } from '../../lib/theme'
import type { TasteStats } from '../../lib/types'
import { useTopOnTab } from '../../lib/useTopOnTab'

// Your profile as others see it (plus your stats). Editing and settings live on their own screens.
export default function YouScreen() {
  const page = useTopOnTab()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { user, refreshUser } = useAuth()
  const [stats, setStats] = useState<TasteStats | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  // Stops a double tap from opening two confirmations or two share sheets.
  const sharing = useRef(false)
  const [sharingPicture, setSharingPicture] = useState(false)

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
    const label = stats?.personality?.ready ? `My film personality on TwoTickets: ${stats.personality.emoji} ${stats.personality.name}.` : "Here's my film taste on TwoTickets."
    // The link is in the text; passing it again as `url` made iPhones send it twice.
    await Share.share({ message: `${label} How well does yours match? ${url}` })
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
      if (!(await confirmMakePublic())) return
      await setCardPublic(true)
      await openShareSheet(code)
    } catch (err) {
      Alert.alert('Could not share', err instanceof Error ? err.message : 'Try again')
    } finally {
      sharing.current = false
    }
  }

  // A deliberate yes before the card goes public; nothing is shared until then.
  async function makeCardPublic() {
    if (sharing.current) return
    sharing.current = true
    try {
      if (await confirmMakePublic()) await setCardPublic(true)
    } catch (err) {
      Alert.alert('Could not update', err instanceof Error ? err.message : 'Try again')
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
  const story = personalityStory(personality, stats?.level, stats?.favourites)

  return (
    <ScrollView
      ref={page}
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

      {personality && <PersonalityCard personality={personality} level={stats?.level} favourites={stats?.favourites} />}
      {story ? (
        <Button
          title="Share as a picture"
          icon="share-social"
          variant="secondary"
          size="md"
          onPress={() => {
            haptic.tap()
            setSharingPicture(true)
          }}
        />
      ) : null}
      {/* One goal at a time: first the personality, then the levels. */}
      {personality?.ready && stats?.level ? <LevelCard level={stats.level} /> : null}
      {personality?.ready ? <StampShelf stamps={stats?.stamps} shown={stats?.shownStamps} nextStamp={stats?.nextStamp} /> : null}
      <MonthCard key={`month-${user.id}`} owner={user.id} picks={picks.loved.map((film) => film.id)} />

      <Card style={styles.tasteCard}>
        <View style={styles.tasteHead}>
          <Text style={type.h3}>Taste Card</Text>
          <View style={[styles.state, user.taste_card_public && styles.statePublic]} accessibilityLabel={user.taste_card_public ? 'Public' : 'Private'}>
            <Ionicons name={user.taste_card_public ? 'globe-outline' : 'lock-closed-outline'} size={14} color={user.taste_card_public ? colors.green : colors.soft} />
            <Text style={[styles.stateText, user.taste_card_public && { color: colors.green }]}>{user.taste_card_public ? 'Public' : 'Private'}</Text>
          </View>
        </View>
        <Text style={type.small}>
          {user.taste_card_public ? 'Anyone with your link can see this card.' : 'Only you can see this card. No link works yet.'}
        </Text>
        <Button title="Preview as a visitor" icon="eye-outline" variant="secondary" size="md" onPress={() => router.push('/card-preview')} />
        {user.taste_card_public ? (
          <>
            <Button title="Share my taste card" icon="share-social" size="md" onPress={shareTasteCard} disabled={!user.referral_code} />
            <Pressable onPress={makeCardPrivate} hitSlop={10} accessibilityRole="button" accessibilityLabel="Make your taste card private" style={{ alignSelf: 'center' }}>
              <Text style={styles.cardStatusAction}>Make private</Text>
            </Pressable>
          </>
        ) : (
          <Button title="Make public…" icon="globe-outline" size="md" onPress={makeCardPublic} disabled={!user.referral_code} />
        )}
      </Card>

      <View style={styles.tiles}>
        <StatTile value={stats?.liked ?? '–'} label="Liked" color={colors.pink} />
        <StatTile value={stats?.disliked ?? '–'} label="Passed" />
        <StatTile value={stats?.notSeen ?? '–'} label="Not seen" />
        <StatTile value={user.streak?.best ?? 0} label="Best 🔥" color={colors.orange} />
      </View>

      <SectionTitle title="Your picks" action={pickCount ? 'Change' : undefined} onAction={() => router.push('/edit-profile')} />
      {pickCount ? (
        <Card onPress={() => router.push('/edit-profile')}>
          <FilmPicksRow loved={picks.loved} hated={picks.hated} inCard />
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
      <PerfectShelf key={user.id} />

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
      {/* A picture of the personality alone; the taste card stays as public or private as it is. */}
      {story ? (
        <ShareCardSheet
          visible={sharingPicture}
          onClose={() => setSharingPicture(false)}
          title="Share your film personality"
          text={personalityStoryText(story, WEB_URL)}
          renderCard={(ref) => <PersonalityStoryCard ref={ref} story={story} />}
        />
      ) : null}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  cardStatusAction: { fontFamily: fonts.semi, fontSize: 13, color: colors.lime },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, gap: 14, paddingBottom: TAB_BAR_SPACE },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topActions: { flexDirection: 'row', gap: 8 },
  hero: { alignItems: 'center', gap: 8, marginTop: 4 },
  addPhoto: { position: 'absolute', right: 2, bottom: 2, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.bg },
  tasteCard: { gap: 10 },
  tasteHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  state: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: colors.cardHigh },
  statePublic: { backgroundColor: 'rgba(95,211,160,0.15)' },
  stateText: { fontFamily: fonts.semi, fontSize: 12, color: colors.soft },
  tiles: { flexDirection: 'row', gap: 8 },
  prompt: { backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 6 },
  promptQuestion: { fontFamily: fonts.semi, color: colors.lime, fontSize: 13 },
  promptAnswer: { fontFamily: fonts.display, color: colors.text, fontSize: 22, lineHeight: 26, letterSpacing: -0.4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  plus: { borderColor: 'rgba(255,210,63,0.4)' },
  plusEmoji: { fontSize: 24 }
})
