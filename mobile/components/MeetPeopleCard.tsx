import Ionicons from '@expo/vector-icons/Ionicons'
import { LinearGradient } from 'expo-linear-gradient'
import { StyleSheet, Text, View } from 'react-native'
import { scoreKnown } from '../lib/matchScore'
import { nextLine, SEEN_ONCE_IN, type MeetState } from '../lib/meetState'
import { colors, fonts, radii, type } from '../lib/theme'
import type { DatingProfile } from '../lib/types'
import { Avatar, Button, Card } from './ui'

type Props = {
  state: MeetState
  me: { name: string; photo_url?: string | null } | null
  /** Where it opens first, when the server names countries. */
  where?: string
  /** Once open: the next person, and what the deck said. */
  next: DatingProfile | null
  loading: boolean
  needsPhoto: boolean
  /** Why the deck didn't load, or why joining didn't save. */
  message: string
  joining: boolean
  onJoin: () => void
  onHow: () => void
  onOpen: () => void
  onPhoto: () => void
  onRefresh: () => void
}

// Meet people, first on the People tab and its one coral card: what it is and a way in before it opens, the next
// person once it has. It never says how many have joined: counts made the app read as a dating app waiting to start.
export function MeetPeopleCard({ state, me, where, next, loading, needsPhoto, message, joining, onJoin, onHow, onOpen, onPhoto, onRefresh }: Props) {
  const person = state === 'open' ? next : null
  const exhausted = state === 'open' && !person && !loading && !needsPhoto
  const soon = state === 'join' || state === 'waiting' || state === 'elsewhere'
  return (
    <Card style={styles.card}>
      <LinearGradient colors={['#AC9BEE', '#FF715B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.sky} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <View style={styles.faces}>
          <View style={[styles.face, { transform: [{ rotate: '-8deg' }] }]}>
            <Avatar uri={me?.photo_url} name={me?.name} size={96} />
          </View>
          <View style={[styles.face, styles.faceRight]}>
            <Avatar uri={person?.photo_url} name={person?.name || '?'} size={96} />
          </View>
        </View>
        <LinearGradient colors={['rgba(36,33,44,0)', 'rgba(36,33,44,0.35)', colors.card]} locations={[0.45, 0.7, 1]} style={StyleSheet.absoluteFill} />
        {!exhausted && (
          <View style={styles.pill}>
            <Text style={styles.pillValue}>{person && scoreKnown(person) ? `${Math.round(person.score)}%` : '??%'}</Text>
            <Text style={styles.pillLabel}>match</Text>
          </View>
        )}
      </LinearGradient>

      <View style={styles.body}>
        {soon && <Text style={styles.soon}>{state === 'elsewhere' && where ? `COMING SOON · STARTING IN ${where.toUpperCase()}` : 'COMING SOON'}</Text>}
        <Text style={styles.title} accessibilityRole="header">Meet people</Text>
        <Text style={type.body}>
          {person
            ? nextLine(person)
            : needsPhoto && state === 'open'
              ? 'Add a photo to start matching. Your taste gets you in the door; a photo lets people say yes.'
              : exhausted
                ? message || 'That’s everyone for now. New people join every day.'
                : 'Swipe through people who love the same films, closest taste first. If you both like each other, you can chat.'}
        </Text>

        {state === 'open' &&
          (needsPhoto ? (
            <Button title="Add a photo" icon="camera" onPress={onPhoto} />
          ) : exhausted ? (
            <Button title="Look again" icon="refresh" variant="secondary" onPress={onRefresh} />
          ) : (
            <Button title="Start meeting people" icon="heart" onPress={onOpen} />
          ))}
        {(state === 'join' || state === 'off') && <Button title="Count me in" icon="heart" loading={joining} onPress={onJoin} />}
        {state === 'off' && <Text style={styles.note}>{SEEN_ONCE_IN}</Text>}
        {state === 'waiting' && (
          <>
            <View style={styles.in}>
              <Ionicons name="checkmark-circle" size={20} color={colors.green} />
              <Text style={styles.inText}>You’re in</Text>
            </View>
            <Text style={styles.note}>Nobody sees you until Meet people opens.</Text>
          </>
        )}
        {!!message && state !== 'open' && <Text style={styles.error} accessibilityRole="alert">{message}</Text>}
        {state !== 'open' && <Button title="See how it works" variant="ghost" size="md" onPress={onHow} />}
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  card: { padding: 0, gap: 0, overflow: 'hidden', borderRadius: radii.xl, borderColor: 'rgba(255,113,91,0.5)' },
  sky: { height: 176, alignItems: 'center' },
  faces: { flexDirection: 'row', marginTop: 26 },
  face: { borderRadius: 52, borderWidth: 4, borderColor: colors.text, backgroundColor: colors.text },
  faceRight: { marginLeft: -20, transform: [{ rotate: '8deg' }] },
  pill: { position: 'absolute', bottom: 14, flexDirection: 'row', alignItems: 'baseline', gap: 4, backgroundColor: colors.lime, borderRadius: radii.pill, paddingHorizontal: 12, paddingVertical: 5 },
  pillValue: { fontFamily: fonts.display, fontSize: 17, letterSpacing: -0.5, color: colors.onLime },
  pillLabel: { fontFamily: fonts.semi, fontSize: 12, color: colors.onLime },
  // One point over the picture: a hairline of its coral showed where the two meet.
  body: { marginTop: -1, backgroundColor: colors.card, paddingHorizontal: 18, paddingTop: 9, paddingBottom: 18, gap: 10 },
  soon: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: colors.cyan },
  title: { ...type.h1 },
  in: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radii.pill, borderWidth: 1, borderColor: 'rgba(95,211,160,0.4)', backgroundColor: 'rgba(95,211,160,0.08)' },
  inText: { fontFamily: fonts.semi, fontSize: 16, color: colors.text },
  note: { color: colors.faint, fontSize: 12, textAlign: 'center' },
  error: { color: colors.red, textAlign: 'center' }
})
