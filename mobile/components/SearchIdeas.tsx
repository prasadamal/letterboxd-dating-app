import { useState } from 'react'
import { Keyboard, Pressable, ScrollView, StyleSheet, Text } from 'react-native'
import { haptic } from '../lib/haptics'
import { searchIdeas } from '../lib/searchIdeas'
import { colors, fonts, radii } from '../lib/theme'
import { playsAbroad } from '../lib/topTen/abroad'
import type { TopFilm } from '../lib/types'

/**
 * One line under a film search box with things to search for, to tap instead of typing. It goes while someone types their
 * own words. The one tapped is filled in; another tap on it empties the search. `edge`: the page's padding, so that the
 * line runs on to the edge of the screen.
 */
export function SearchIdeas({ query, onSearch, films, coming = true, edge }: { query: string; onSearch: (words: string) => void; films?: TopFilm[]; coming?: boolean; edge: number }) {
  // The same words for as long as the page is open: they must not change under someone's finger.
  const [ideas] = useState(() => searchIdeas({ films, coming, abroad: playsAbroad(), day: Math.floor(Date.now() / 86_400_000) }))
  if (query && !ideas.includes(query)) return null
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0, marginHorizontal: -edge }}
      contentContainerStyle={[styles.row, { paddingHorizontal: edge }]}
    >
      {ideas.map((idea) => {
        const on = idea === query
        return (
          <Pressable
            key={idea}
            onPress={() => {
              haptic.select()
              // The films found are under the keyboard otherwise.
              Keyboard.dismiss()
              onSearch(on ? '' : idea)
            }}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="button"
            accessibilityLabel={on ? `${idea}: clear this search` : `Search for ${idea}`}
            style={({ pressed }) => [styles.pill, on && styles.on, pressed && { opacity: 0.75 }]}
          >
            <Text style={[styles.word, on && { color: colors.onLime }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>
              {idea}
            </Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  row: { gap: 8 },
  pill: { borderRadius: radii.pill, backgroundColor: colors.cardHigh, paddingHorizontal: 15, paddingVertical: 8, minHeight: 36, justifyContent: 'center' },
  on: { backgroundColor: colors.cyan },
  word: { fontFamily: fonts.semi, fontSize: 14, color: colors.soft }
})
