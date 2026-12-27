import { LinearGradient } from 'expo-linear-gradient'
import { useEffect, useState } from 'react'
import { Animated, Modal, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, fonts, type } from '../lib/theme'
import { scoreKnown } from '../lib/matchScore'
import type { DatingProfile } from '../lib/types'
import { Avatar, Button } from './ui'
import { MatchStoryCard, ShareCardSheet } from './StoryCards'
import { matchStoryLine } from '../lib/storyCards'
import { WEB_URL } from '../lib/profileOptions'

type Props = {
  match: DatingProfile | null
  me: { name: string; photo_url?: string | null } | null
  onChat: () => void
  onClose: () => void
}

// The "It's a match" moment: both faces, the taste match and a straight path to saying hi.
export function MatchOverlay({ match, me, onChat, onClose }: Props) {
  const insets = useSafeAreaInsets()
  const [scale] = useState(() => new Animated.Value(0.6))
  const [opacity] = useState(() => new Animated.Value(0))

  useEffect(() => {
    if (!match) return
    scale.setValue(0.6)
    opacity.setValue(0)
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true })
    ]).start()
  }, [match, scale, opacity])

  // The best opener: a film you both can't stand or both love most, else a film you both loved.
  const sharedHate = match?.hatedFilms?.find((film) => match.sharedBottomIds?.includes(film.id))?.title
  const sharedFavourite = match?.topFilms?.find((film) => match.sharedTopIds?.includes(film.id))?.title
  const firstShared = match?.sharedLoved?.[0]
  const short = (title: string) => title.replace(/\s*\(\d{4}\)$/, '')
  const [sharing, setSharing] = useState(false)
  const storyLine = matchStoryLine({ sharedHate, sharedFavourite, firstShared })
  return (
    <Modal visible={Boolean(match)} animationType="fade" transparent onRequestClose={onClose}>
      <LinearGradient colors={['#2B2342', colors.bg, '#3B1F2A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.screen, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}>
        {match && (
          <Animated.View style={[styles.content, { opacity, transform: [{ scale }] }]}>
            <Text style={styles.kicker}>🎬 IT&apos;S A</Text>
            <Text style={styles.title} maxFontSizeMultiplier={1.1}>MATCH</Text>
            <View style={styles.faces}>
              <View style={[styles.face, { transform: [{ rotate: '-8deg' }] }]}>
                <Avatar uri={me?.photo_url} name={me?.name} size={128} />
              </View>
              <View style={[styles.face, styles.faceRight, { transform: [{ rotate: '8deg' }] }]}>
                <Avatar uri={match.photo_url} name={match.name} size={128} />
              </View>
            </View>
            <Text style={styles.score}>{scoreKnown(match) ? `${Math.round(match.score)}% film-compatible` : 'Film match'}</Text>
            <Text style={[type.body, styles.sub]}>
              {sharedHate
                ? `You both can’t stand ${short(sharedHate)}. Start there.`
                : sharedFavourite
                ? `You both love ${short(sharedFavourite)} most. Start there.`
                : firstShared
                  ? `You both loved ${short(firstShared)}. Start there.`
                  : `You and ${match.name} liked each other.`}
            </Text>
          </Animated.View>
        )}
        <View style={styles.actions}>
          <Button title={`Say hi to ${match?.name ?? ''}`} icon="chatbubble-ellipses" onPress={onChat} />
          <Button title="Share the moment" icon="share-social" variant="secondary" onPress={() => setSharing(true)} />
          <Button title="Keep swiping" variant="ghost" onPress={onClose} />
        </View>
        {/* No names or photos on the card: only why you clicked. */}
        <ShareCardSheet
          visible={sharing && Boolean(match)}
          onClose={() => setSharing(false)}
          title="Share your match"
          text={`${storyLine} 🎟️ ${scoreKnown(match) ? `${Math.round(match?.score ?? 0)}% film-compatible` : 'A film match'} on TwoTickets. ${WEB_URL}`}
          renderCard={(ref) => <MatchStoryCard ref={ref} score={scoreKnown(match) ? (match?.score ?? null) : null} line={storyLine} />}
        />
      </LinearGradient>
    </Modal>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24, justifyContent: 'space-between' },
  content: { alignItems: 'center', gap: 10, marginTop: 20 },
  kicker: { fontFamily: fonts.bold, color: colors.cyan, fontSize: 18, letterSpacing: 4 },
  title: { fontFamily: fonts.display, color: colors.lime, fontSize: 76, lineHeight: 78, letterSpacing: -3 },
  faces: { flexDirection: 'row', marginVertical: 18 },
  face: { borderRadius: 70, borderWidth: 4, borderColor: colors.text, backgroundColor: colors.text },
  faceRight: { marginLeft: -26 },
  score: { textAlign: 'center', fontFamily: fonts.display, color: colors.onLime, backgroundColor: colors.lime, fontSize: 22, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999, overflow: 'hidden' },
  sub: { color: colors.text, textAlign: 'center', marginTop: 6 },
  actions: { gap: 4 }
})
