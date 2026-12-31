import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { GENRES, LANGUAGES, toggle, type FilmTaste } from '../lib/filmTaste'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii, type } from '../lib/theme'
import { Button, Chip } from './ui'

const ALL_LANGUAGES = LANGUAGES.map((l) => l.name)

/** Languages and genres to start the top ten from. "All" is on until something is chosen. */
export function TasteChooser({ taste, onChange, onDone }: { taste: FilmTaste; onChange: (taste: FilmTaste) => void; onDone: () => void }) {
  const { languages, genres } = taste
  const tile = (name: string, own: string, on: boolean, press: () => void) => (
    <Pressable
      key={name}
      onPress={() => {
        haptic.select()
        press()
      }}
      accessibilityRole="checkbox"
      aria-checked={on}
      accessibilityLabel={name}
      style={({ pressed }) => [styles.tile, on && styles.tileOn, pressed && { opacity: 0.8 }]}
    >
      <Text style={styles.own} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
        {own}
      </Text>
      <Text style={[styles.name, on && styles.nameOn]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {name}
      </Text>
      {on && (
        <View style={styles.tick}>
          <Ionicons name="checkmark" size={12} color={colors.onLime} />
        </View>
      )}
    </Pressable>
  )
  return (
    <View style={styles.wrap}>
      <ScrollView style={styles.list} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={type.h1} accessibilityRole="header">
          What do you watch?
        </Text>
        <Text style={type.body}>Choose as many as you like. We’ll start you with a top 10 from them.</Text>
        <Text style={styles.heading}>Languages</Text>
        <View style={styles.tiles}>
          {tile('All languages', '🍿', !languages.length, () => onChange({ ...taste, languages: [] }))}
          {LANGUAGES.map(({ name, own }) => tile(name, own, languages.includes(name), () => onChange({ ...taste, languages: toggle(languages, name, ALL_LANGUAGES) })))}
        </View>
        <Text style={styles.heading}>Genres</Text>
        <View style={styles.chips}>
          <Chip label="All genres" accessibilityRole="checkbox" selected={!genres.length} onPress={() => onChange({ ...taste, genres: [] })} />
          {GENRES.map((name) => (
            <Chip key={name} label={name} accessibilityRole="checkbox" selected={genres.includes(name)} onPress={() => onChange({ ...taste, genres: toggle(genres, name, GENRES) })} />
          ))}
        </View>
      </ScrollView>
      <Button title="Show my top 10" icon="arrow-forward" onPress={onDone} />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: 12 },
  list: { flex: 1, marginHorizontal: -24 },
  body: { paddingHorizontal: 24, paddingBottom: 12, gap: 12 },
  heading: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.text, marginTop: 6 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  // Three in a row, whatever the phone's width.
  tile: { flexBasis: '30%', flexGrow: 1, minHeight: 72, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 8 },
  tileOn: { borderColor: colors.lime, backgroundColor: 'rgba(255,113,91,0.16)' },
  own: { fontSize: 20, lineHeight: 28, fontWeight: '700', color: colors.text, textAlign: 'center' },
  name: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  nameOn: { color: colors.text },
  // On the corner, clear of the longer names (മലയാളം).
  tick: { position: 'absolute', top: -6, right: -4, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }
})
