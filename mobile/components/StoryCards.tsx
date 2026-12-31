import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { forwardRef, useRef, useState, type ReactNode } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { finishOf } from '../lib/filmLevel'
import { haptic } from '../lib/haptics'
import type { PersonalityStory } from '../lib/personality'
import { WEB_URL } from '../lib/profileOptions'
import { shareViewAsImage } from '../lib/shareImage'
import type { DailyStory } from '../lib/storyCards'
import { colors, fonts, radii } from '../lib/theme'
import { Button, DrawnText } from './ui'

// Story-shaped (9:16) cards drawn at a fixed size, so the saved picture looks the same on every phone.
const W = 300
const H = 533
const site = WEB_URL.replace(/^https?:\/\//, '')

const TILE = {
  love: { icon: 'heart' as const, bg: colors.pink },
  hate: { icon: 'close' as const, bg: colors.red },
  meh: { icon: 'remove' as const, bg: '#8C7330' },
  skip: { icon: 'eye-off' as const, bg: '#4A4558' }
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <LinearGradient colors={['#2B2342', colors.bg, '#3B1F2A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.frame}>
      {children}
      <DrawnText style={styles.footer}>🎟️ TwoTickets · {site}</DrawnText>
    </LinearGradient>
  )
}

export const DailyStoryCard = forwardRef<View, { story: DailyStory }>(function DailyStoryCard({ story }, ref) {
  return (
    <View ref={ref} collapsable={false} testID="story-picture">
      <Frame>
        <DrawnText style={styles.kicker}>DAILY #{story.number}</DrawnText>
        <DrawnText style={styles.big}>My ten</DrawnText>
        <View style={styles.grid}>
          {story.tiles.map((tile, i) => (
            <View key={i} style={[styles.tile, { backgroundColor: tile ? TILE[tile].bg : 'rgba(255,255,255,0.08)' }]}>
              {tile && <Ionicons name={TILE[tile].icon} size={20} color={colors.onLime} />}
            </View>
          ))}
        </View>
        <DrawnText style={styles.counts}>
          {story.liked} liked · {story.disliked} didn&apos;t · {story.unseen} not seen
        </DrawnText>
        {story.agreement != null && (
          <View style={styles.statRow}>
            <DrawnText style={styles.stat}>{story.agreement}%</DrawnText>
            <DrawnText style={styles.statLabel}>in sync with the crowd{'\n'}{story.verdict}</DrawnText>
          </View>
        )}
        {story.hotTake && <DrawnText style={styles.hotTake}>🌶️ {story.hotTake}</DrawnText>}
        {story.streak >= 2 && <DrawnText style={styles.streak}>🔥 {story.streak}-day streak</DrawnText>}
      </Frame>
    </View>
  )
})

/** `score` is null while there is too little to go on: "0%" would say the opposite of a match. */
export const MatchStoryCard = forwardRef<View, { score: number | null; line: string }>(function MatchStoryCard({ score, line }, ref) {
  return (
    <View ref={ref} collapsable={false} testID="story-picture">
      <Frame>
        <DrawnText style={styles.kicker}>🎬 IT&apos;S A</DrawnText>
        <DrawnText style={[styles.big, { fontSize: 64, lineHeight: 66, color: colors.lime }]}>MATCH</DrawnText>
        <DrawnText style={styles.score}>{score == null ? 'A film match' : `${Math.round(score)}% film-compatible`}</DrawnText>
        <DrawnText style={styles.matchLine}>{line}</DrawnText>
        <DrawnText style={styles.invite}>Find who shares your film taste</DrawnText>
      </Frame>
    </View>
  )
})

/** The film personality in its own colours, with the edge of the film level. Only the taste: no name, no photo. */
export const PersonalityStoryCard = forwardRef<View, { story: PersonalityStory }>(function PersonalityStoryCard({ story }, ref) {
  const edge = finishOf(story.finish)
  return (
    <View ref={ref} collapsable={false} testID="story-picture">
      <LinearGradient colors={edge ?? story.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.personalityEdge}>
        <LinearGradient colors={story.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.personality}>
          {/* White words stay readable on the light colours too. */}
          <LinearGradient colors={['rgba(23,21,29,0.08)', 'rgba(23,21,29,0.4)']} style={StyleSheet.absoluteFill} />
          <DrawnText style={styles.personalityKicker}>MY FILM PERSONALITY</DrawnText>
          <View style={styles.personalityTop}>
            <DrawnText style={styles.personalityEmoji}>{story.emoji}</DrawnText>
            {story.level ? <DrawnText style={styles.personalityChip}>{story.level}</DrawnText> : null}
          </View>
          <DrawnText style={[styles.personalityName, story.name.length > 20 && styles.personalityLongName]}>{story.name}</DrawnText>
          <DrawnText style={styles.personalityLine}>{story.tagline}</DrawnText>
          <View style={styles.personalityChips}>
            {story.traits.map((chip) => (
              <DrawnText key={chip} style={styles.personalityChip}>
                {chip}
              </DrawnText>
            ))}
          </View>
          {story.favourites.length > 0 && (
            <View style={styles.personalityFavourites}>
              {story.favourites.map((f) => (
                <View key={f.label} style={styles.personalityFavourite}>
                  <DrawnText style={styles.personalityLabel} numberOfLines={1}>
                    {f.label}
                  </DrawnText>
                  <DrawnText style={styles.personalityValue} numberOfLines={1}>
                    {f.value}
                  </DrawnText>
                </View>
              ))}
            </View>
          )}
          <View style={styles.personalityFoot}>
            <DrawnText style={styles.personalityAsk}>What&apos;s yours?</DrawnText>
            <DrawnText style={styles.personalitySite}>🎟️ TwoTickets · {site}</DrawnText>
          </View>
        </LinearGradient>
      </LinearGradient>
    </View>
  )
})

/**
 * A preview of a card with "Share" (as a picture, text as the fallback). `renderCard` gets the ref to
 * capture. A ref guards against a double tap opening two share sheets.
 */
export function ShareCardSheet({
  visible,
  onClose,
  text,
  title,
  about = '',
  renderCard,
  children
}: {
  visible: boolean
  onClose: () => void
  text: string
  title: string
  /** What the card shows now, where it can change while the sheet is open. */
  about?: string
  renderCard: (ref: React.RefObject<View | null>) => ReactNode
  /** Between the card and Share: a way to change the card. */
  children?: ReactNode
}) {
  const insets = useSafeAreaInsets()
  const card = useRef<View>(null)
  const sharing = useRef(false)
  const [busy, setBusy] = useState(false)
  // Web version on a slow phone: this picture is ready, and the browser wants a fresh tap to share it.
  const [again, setAgain] = useState<string | null>(null)

  async function share() {
    if (sharing.current) return
    sharing.current = true
    setBusy(true)
    haptic.tap()
    try {
      setAgain((await shareViewAsImage(card, { text, title, about })) === 'again' ? about : null)
    } finally {
      sharing.current = false
      setBusy(false)
    }
  }

  function close() {
    setAgain(null)
    onClose()
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <View style={[styles.sheet, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
        <Pressable onPress={close} style={styles.close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
        <ScrollView contentContainerStyle={styles.preview}>{renderCard(card)}</ScrollView>
        <View style={{ gap: 4, paddingHorizontal: 24 }}>
          {children}
          {again === about && (
            <Text style={styles.again} accessibilityRole="alert">
              Your picture is ready. Tap Share once more.
            </Text>
          )}
          <Button title="Share" icon="share-social" loading={busy} disabled={busy} onPress={share} />
          <Button title="Not now" variant="ghost" onPress={close} />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  frame: { width: W, height: H, borderRadius: radii.xl, padding: 26, gap: 14, justifyContent: 'center', overflow: 'hidden' },
  kicker: { fontFamily: fonts.bold, color: colors.cyan, fontSize: 14, letterSpacing: 3 },
  big: { fontFamily: fonts.display, color: colors.text, fontSize: 44, lineHeight: 48, letterSpacing: -1.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: 5 * 40 + 4 * 8 },
  tile: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  counts: { fontFamily: fonts.semi, color: colors.soft, fontSize: 15 },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stat: { fontFamily: fonts.display, color: colors.lime, fontSize: 40, letterSpacing: -1.5 },
  statLabel: { color: colors.soft, fontSize: 13, lineHeight: 18, flex: 1 },
  hotTake: { fontFamily: fonts.semi, color: colors.text, fontSize: 15, lineHeight: 21 },
  streak: { fontFamily: fonts.bold, color: colors.orange, fontSize: 16 },
  score: { alignSelf: 'flex-start', fontFamily: fonts.display, color: colors.onLime, backgroundColor: colors.lime, fontSize: 20, paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, overflow: 'hidden' },
  matchLine: { fontFamily: fonts.display, color: colors.text, fontSize: 28, lineHeight: 32, letterSpacing: -0.6 },
  invite: { color: colors.soft, fontSize: 14 },
  personalityEdge: { width: W, height: H, borderRadius: radii.xl, padding: 5, overflow: 'hidden' },
  personality: { flex: 1, borderRadius: radii.xl - 5, padding: 22, gap: 8, overflow: 'hidden' },
  personalityKicker: { fontFamily: fonts.bold, color: 'rgba(255,255,255,0.85)', fontSize: 12, letterSpacing: 2.5 },
  personalityTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  personalityEmoji: { fontSize: 60, lineHeight: 74 },
  personalityName: { fontFamily: fonts.display, color: '#fff', fontSize: 38, lineHeight: 41, letterSpacing: -1.2 },
  personalityLongName: { fontSize: 31, lineHeight: 34, letterSpacing: -0.9 },
  personalityLine: { color: 'rgba(255,255,255,0.94)', fontSize: 15, lineHeight: 21 },
  // Two rows: a third would push the last lines out of the picture.
  personalityChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxHeight: 2 * 26 + 6, overflow: 'hidden' },
  personalityChip: { fontFamily: fonts.semi, color: '#fff', fontSize: 12, lineHeight: 16, backgroundColor: 'rgba(23,21,29,0.34)', borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden' },
  personalityFavourites: { gap: 4, marginTop: 2 },
  personalityFavourite: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  personalityLabel: { flexShrink: 0, color: 'rgba(255,255,255,0.85)', fontSize: 12, lineHeight: 18 },
  personalityValue: { flexShrink: 1, fontFamily: fonts.bold, color: '#fff', fontSize: 13, lineHeight: 18 },
  personalityFoot: { marginTop: 'auto', gap: 2 },
  personalityAsk: { fontFamily: fonts.display, color: '#fff', fontSize: 20, letterSpacing: -0.4 },
  personalitySite: { fontFamily: fonts.semi, color: 'rgba(255,255,255,0.85)', fontSize: 12, letterSpacing: 0.3 },
  footer: { position: 'absolute', left: 26, bottom: 22, fontFamily: fonts.semi, color: colors.muted, fontSize: 12, letterSpacing: 0.5 },
  sheet: { flex: 1, backgroundColor: 'rgba(15,13,20,0.96)', gap: 12 },
  close: { alignSelf: 'flex-end', paddingHorizontal: 20 },
  preview: { alignItems: 'center', paddingVertical: 8 },
  again: { fontFamily: fonts.semi, color: colors.text, fontSize: 14, textAlign: 'center', paddingBottom: 6 }
})
