import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { apiFetch } from '../lib/api'
import { cardLine, type ListCard, type ListsAnswer } from '../lib/filmLists'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii, type } from '../lib/theme'
import { Poster, SectionTitle } from './ui'

const WIDE = 164

/** The first three films, fanned out like cards in a hand. */
function Fan({ films }: { films: ListCard['films'] }) {
  return (
    <View style={styles.fan}>
      {films.map((film, i) => (
        <View key={film.id} style={{ marginLeft: i ? -20 : 2, zIndex: i === 1 ? 1 : 0, transform: [{ rotate: films.length === 3 ? `${[-5, 0, 5][i]}deg` : '0deg' }] }}>
          <Poster film={{ ...film, origin_language: film.origin_language ?? undefined }} width={56} height={84} style={{ borderRadius: 8 }} />
        </View>
      ))}
    </View>
  )
}

/** People's own film lists and their friends', in a row to swipe. `edge`: the page's padding, so that the row runs on to the edge. */
export function FilmListsRow({ edge }: { edge: number }) {
  const router = useRouter()
  const [lists, setLists] = useState<ListsAnswer | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      setLists(await apiFetch<ListsAnswer>('/lists'))
      setFailed(false)
    } catch {
      // What was on screen stays; without anything, the row says so.
      setFailed(true)
    }
  }, [])
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load])
  )

  const go = (to: () => void) => () => {
    haptic.tap()
    to()
  }
  const cards = lists ? [...lists.mine, ...lists.friends] : []
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title="Film lists" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -edge }} contentContainerStyle={[styles.row, { paddingHorizontal: edge }]}>
        <Pressable onPress={go(() => router.push('/film-list'))} accessibilityRole="button" accessibilityLabel="New film list" style={({ pressed }) => [styles.card, styles.new, pressed && styles.pressed]}>
          <Ionicons name="add" size={32} color={colors.lime} />
          <Text style={styles.title} maxFontSizeMultiplier={1.4}>New list</Text>
        </Pressable>
        {failed && !lists && (
          <Pressable onPress={go(() => { setFailed(false); void load() })} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.failed, pressed && styles.pressed]}>
            <Ionicons name="refresh" size={24} color={colors.soft} />
            <Text style={[type.small, { textAlign: 'center' }]} maxFontSizeMultiplier={1.4}>Couldn’t load the lists. Tap to try again.</Text>
          </Pressable>
        )}
        {cards.map((list) => (
          <Pressable
            key={list.code}
            onPress={go(() => router.push({ pathname: '/list', params: { code: list.code } }))}
            accessibilityRole="button"
            accessibilityLabel={`${list.title}. ${cardLine(list)}`}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            <Fan films={list.films} />
            <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.4}>{list.title}</Text>
            <Text style={[type.small, { marginTop: 'auto' }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{cardLine(list)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { gap: 10 },
  card: { width: WIDE, minHeight: 190, padding: 14, gap: 10, borderRadius: radii.lg, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  pressed: { opacity: 0.8 },
  new: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent', borderWidth: 2, borderStyle: 'dashed', borderColor: `${colors.lime}99` },
  failed: { alignItems: 'center', justifyContent: 'center' },
  fan: { flexDirection: 'row', height: 90, alignItems: 'center' },
  title: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20, color: colors.text }
})
