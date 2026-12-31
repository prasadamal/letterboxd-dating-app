import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { films, levelProgress, nextStep } from '../lib/filmLevel'
import { colors, fonts, radii, type } from '../lib/theme'
import type { FilmLevel } from '../lib/types'
import { Button, Card, ProgressBar } from './ui'

/** On You, under the personality: your level, how far the next one is, and what it gives your profile. */
export function LevelCard({ level }: { level: FilmLevel }) {
  const router = useRouter()
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.emoji}>{level.emoji}</Text>
        <View style={{ flex: 1 }}>
          <Text style={type.h3}>{level.name}</Text>
          <Text style={type.small}>
            Level {level.number} · {films(level.count)} rated
          </Text>
        </View>
      </View>
      {level.next ? (
        <>
          <ProgressBar value={levelProgress(level)} label={nextStep(level)} />
          <Text style={type.body}>
            <Text style={styles.strong}>{nextStep(level)}.</Text> It adds {level.next.gives}.
          </Text>
          <Button title="Rate more films" icon="add" variant="secondary" size="md" onPress={() => router.push('/(tabs)/taste')} />
          <Text style={type.small}>Films you liked, didn’t like or found so-so count. “Not seen” doesn’t.</Text>
        </>
      ) : (
        <Text style={type.body}>{nextStep(level)}. You’ve won everything we have.</Text>
      )}
    </Card>
  )
}

/** On Today, once the day is done: one line with the way to the next level, or the level just reached. */
export function LevelLine({ level, isNew }: { level: FilmLevel; isNew: boolean }) {
  const router = useRouter()
  if (!level.next && !isNew) return null
  const title = isNew ? `New level: ${level.name}!` : nextStep(level)
  const text = isNew ? 'Your profile just got better. Have a look.' : `It adds ${level.next?.gives} to your profile.`
  return (
    <Pressable onPress={() => router.push('/(tabs)/profile')} accessibilityRole="button" accessibilityLabel={`${title} ${text}`} style={({ pressed }) => [styles.line, isNew && styles.lineNew, pressed && { opacity: 0.85 }]}>
      <Text style={styles.lineEmoji}>{isNew ? level.emoji : level.next?.emoji}</Text>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={styles.strong}>{title}</Text>
        {isNew ? null : <ProgressBar value={levelProgress(level)} label={nextStep(level)} height={6} />}
        <Text style={type.small}>{text}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  emoji: { fontSize: 32 },
  strong: { fontFamily: fonts.bold, color: colors.text, fontSize: 15 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: 14 },
  lineNew: { borderColor: colors.gold },
  lineEmoji: { fontSize: 28 }
})
