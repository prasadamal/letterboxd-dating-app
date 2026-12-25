import { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { Button } from '../ui'
import { colors, radii, type } from '../../lib/theme'
import type { Own } from '../../lib/topTen/keep'
import { print } from './look'
import type { TicketFilm } from './FilmTicket'

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')

// "Want to add anything?": finds a film on our list as they type, or takes the title as they typed it.
export function AddFilm({ films, picked, onAdd }: { films: TicketFilm[]; picked: number[]; onAdd: (film: Own) => void }) {
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState('')
  const title = typed.replace(/\s+/g, ' ').trim()
  const find = plain(title)
  const starts = (f: TicketFilm) => (plain(f.title).startsWith(find) ? 1 : 0)
  const matches = find.length < 2 ? [] : films
    .filter((f) => plain(f.title).includes(find) || plain(f.by || '').includes(find))
    .sort((a, b) => starts(b) - starts(a) || (b.fame || 0) - (a.fame || 0))
    .slice(0, 4)

  function add(film?: TicketFilm) {
    if (!title) return
    const known = film || films.find((f) => plain(f.title) === find)
    if (known && picked.includes(known.id)) {
      setNote(`${known.title} is already in.`)
      return
    }
    // A film nobody has listed gets a number below zero, so it never turns up in a link.
    onAdd(known ? { id: known.id, title: known.title } : { id: Math.min(0, ...films.map((f) => f.id)) - 1, title })
    setNote(`${known ? known.title : title} is in.`)
    setTyped('')
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          maxFontSizeMultiplier={1.25}
          value={typed}
          onChangeText={(value) => {
            setTyped(value)
            setNote('')
          }}
          onSubmitEditing={() => add()}
          maxLength={40}
          placeholder="A 2026 film we missed"
          placeholderTextColor={colors.faint}
          accessibilityLabel="A 2026 film we missed"
          autoCorrect={false}
          returnKeyType="done"
        />
        <Button title="Add" size="md" onPress={() => add()} disabled={!title} />
      </View>
      {matches.map((film) => {
        const there = picked.includes(film.id)
        return (
          <Pressable key={film.id} onPress={() => add(film)} accessibilityRole="button" accessibilityLabel={there ? `${film.title}, already in` : `Add ${film.title}`} style={({ pressed }) => [styles.match, pressed && { opacity: 0.7 }]}>
            <Text style={styles.matchTitle} numberOfLines={1}>{film.title}</Text>
            <Text style={type.small}>{there ? 'already in' : film.language || 'yours'}</Text>
          </Pressable>
        )
      })}
      {!!note && <Text style={type.small} accessibilityRole="alert">{note}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.sm, color: colors.text, paddingHorizontal: 16, paddingVertical: 13, fontSize: 16, minWidth: 0 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: 6, backgroundColor: colors.cardHigh },
  matchTitle: { flex: 1, fontFamily: print, fontSize: 16, color: colors.text }
})
