import { useEffect, useRef, useState } from 'react'
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent, type ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, IconButton } from '../ui'
import { colors, radii, type } from '../../lib/theme'
import { outcome, type Adding } from '../../lib/topTen/adding'
import { findFilms, sameTitle } from '../../lib/topTen/find'
import type { Own } from '../../lib/topTen/keep'
import { lookUp, shareFilm, type SharedFilm } from '../../lib/topTen/shared'
import { print } from './look'
import type { TicketFilm } from './FilmTicket'

/** Films that others added and this person hasn't seen yet, at most this many. */
const OTHERS = 5

/**
 * The box stands near the end of a long page, just above the keyboard or the button bar: what shows under it was out of
 * sight. With this the page moves the box to its top. `page` and `panel` go to the page and to the part of it with the box.
 */
export function useBoxInSight() {
  const insets = useSafeAreaInsets()
  const page = useRef<ScrollView>(null)
  const top = useRef(0)
  return {
    page,
    onPanel: (e: LayoutChangeEvent) => { top.current = e.nativeEvent.layout.y },
    // A frame later the page is as long as it has become.
    onGrow: (within: number) => requestAnimationFrame(() => page.current?.scrollTo({ y: Math.max(0, top.current + within - insets.top - 16), animated: true }))
  }
}

/** What the page does with the films people add by hand. */
export type Adds = {
  /** The ones this person added: theirs to change, or to take out (the page then offers Undo). */
  mine: TicketFilm[]
  others: SharedFilm[]
  /** `byHand`: typed by this person, not taken from what others added. */
  onAdd: (film: Own, byHand: boolean) => void
  /** The film with the number `was` is now this one, or has this title. */
  onChange: (was: number, film: Own) => void
  onRemove: (id: number) => void
}

// "Want to add anything?": finds a film on our list as they type, in any spelling. Any other title is looked up (is there
// such a film, of 2026, and how is it spelled?) and then there for the next person too. What nobody knows, or what can't be
// looked up now, is taken as typed, for this person only (lib/topTen/adding.ts). "Added by you" lists what this person
// added and who can find it, each with Edit (the same box and the same check, and the film keeps its place) and a way out.
export function AddFilm({ films, picked, adds, onGrow }: { films: TicketFilm[]; picked: number[]; adds: Adds; onGrow: (within: number) => void }) {
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState('')
  const [step, setStep] = useState<Adding>({ at: 'typing' })
  const [editing, setEditing] = useState<TicketFilm | null>(null)
  const input = useRef<TextInput>(null)
  // Goes up with every letter and every film added: an answer to an earlier question is then too late.
  const turn = useRef(0)
  useEffect(() => () => { turn.current = -1 }, [])
  const title = typed.replace(/\s+/g, ' ').trim()
  // The film being changed isn't a match for its own new title.
  const pool = editing ? films.filter((film) => film.id !== editing.id) : films
  const untouched = editing?.title === title
  const matches = step.at === 'typing' && !untouched ? findFilms(pool, title) : []

  function done(said: string) {
    turn.current++
    setStep({ at: 'typing' })
    setTyped('')
    setEditing(null)
    setNote(said)
  }

  async function add(film: Own, byHand = true) {
    const there = pool.find((known) => picked.includes(known.id) && sameTitle(known.title, film.title))
    const said = editing ? `It’s ${film.title} now` : `${film.title} is in`
    done(there ? `${film.title} is already in${editing ? `, so ${editing.title} is out` : ''}.` : `${said}.`)
    if (editing) adds.onChange(editing.id, there || film)
    else if (!there) adds.onAdd(film, byHand)
    if (there || film.id === editing?.id) return
    const mine = turn.current
    if ((await shareFilm(film.id)) && mine === turn.current) setNote(`${said}, and there for the next person too.`)
  }

  // A film nobody else has gets a number below zero, so it never turns up in a link.
  function keep(as: string, more = '') {
    done(`${editing ? `It’s ${as} now` : `${as} is in`}, just for you.${more}`)
    const id = editing && editing.id < 0 ? editing.id : Math.min(0, ...films.map((f) => f.id)) - 1
    if (editing) adds.onChange(editing.id, { id, title: as })
    else adds.onAdd({ id, title: as }, true)
  }

  function edit(film: TicketFilm) {
    turn.current++
    setStep({ at: 'typing' })
    setEditing(film)
    setTyped(film.title)
    setNote('')
    input.current?.focus()
  }

  async function check() {
    if (!title || step.at === 'checking') return
    Keyboard.dismiss()
    // Saved as it was. One that was only typed is looked up again: there may have been no connection.
    if (editing && untouched && editing.id > 0) return done('')
    const known = findFilms(pool, title)[0]
    if (known && sameTitle(known.title, title)) return add(known)
    const mine = ++turn.current
    setNote('')
    setStep({ at: 'checking', title })
    const next = outcome(title, await lookUp(title), pool)
    if (mine !== turn.current) return
    if ('add' in next) return add(next.add)
    if ('ask' in next) return setStep(next.ask)
    keep(next.keep, next.checked ? ' We know no 2026 film by that name: is it spelled right?' : ' We couldn’t check it right now.')
  }

  const row = (film: TicketFilm, byHand = true) => {
    const there = picked.includes(film.id)
    return (
      <Pressable key={film.id} onPress={() => add(film, byHand)} accessibilityRole="button" accessibilityLabel={there ? `${film.title}, already in` : `${editing ? 'Change it to' : 'Add'} ${film.title}`} style={({ pressed }) => [styles.match, pressed && { opacity: 0.7 }]}>
        <Text style={styles.matchTitle} numberOfLines={1}>{film.title}</Text>
        <Text style={type.small}>{there ? 'already in' : film.language || (film.id < 0 ? 'yours' : '')}</Text>
      </Pressable>
    )
  }

  return (
    <View
      style={{ gap: 8 }}
      onLayout={(e) => {
        if (title || note) onGrow(e.nativeEvent.layout.y)
      }}
    >
      {editing && (
        <View style={styles.row}>
          <Text style={[type.small, { flex: 1 }]}>Changing {editing.title}</Text>
          <Button title="Cancel" variant="ghost" size="md" onPress={() => done('')} />
        </View>
      )}
      <View style={styles.row}>
        <TextInput
          ref={input}
          style={styles.input}
          maxFontSizeMultiplier={1.25}
          value={typed}
          onChangeText={(value) => {
            turn.current++
            setTyped(value)
            setNote('')
            setStep({ at: 'typing' })
          }}
          onSubmitEditing={check}
          maxLength={60}
          placeholder="A 2026 film we missed"
          placeholderTextColor={colors.faint}
          accessibilityLabel="A 2026 film we missed"
          autoCorrect={false}
          returnKeyType="done"
        />
        <Button title={editing ? 'Save' : 'Add'} size="md" onPress={check} disabled={!title} loading={step.at === 'checking'} />
      </View>
      {matches.map((film) => row(film))}
      {step.at === 'checking' && <Text style={type.small} accessibilityLiveRegion="polite">Checking the year and the spelling…</Text>}
      {step.at === 'asking' && (
        <>
          <Text style={styles.ask} accessibilityRole="alert">
            {step.elsewhere ? `${step.elsewhere.title} is from ${step.elsewhere.year}, not 2026. ` : ''}
            {step.films.length ? (step.elsewhere ? 'Did you mean one of these?' : 'Is it one of these?') : ''}
          </Text>
          {step.films.map((film) => row(film))}
          <Button title={editing ? 'Keep what I typed, just for me' : step.films.length ? 'No, add mine just for me' : 'Add it anyway, just for me'} variant="secondary" size="md" onPress={() => keep(step.title)} />
        </>
      )}
      {!!note && <Text style={type.small} accessibilityRole="alert">{note}</Text>}
      {!title && !editing && adds.mine.length > 0 && (
        <View style={styles.list}>
          <Text style={type.small}>Added by you</Text>
          {adds.mine.map((film) => (
            <View key={film.id} style={[styles.match, styles.own]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ownTitle} numberOfLines={2}>{film.title}</Text>
                <View style={styles.who}>
                  <View style={[styles.dot, { backgroundColor: film.id < 0 ? colors.violet : colors.green }]} />
                  <Text style={[type.small, { flex: 1 }]}>{film.id < 0 ? 'Only on your list' : 'Everyone can find it'}</Text>
                </View>
              </View>
              <IconButton icon="pencil" size={40} onPress={() => edit(film)} accessibilityLabel={`Edit ${film.title}`} />
              <IconButton icon="trash-outline" size={40} onPress={() => { done(''); adds.onRemove(film.id) }} accessibilityLabel={`Take ${film.title} out`} />
            </View>
          ))}
        </View>
      )}
      {!title && !editing && adds.others.length > 0 && (
        <View style={styles.list}>
          <Text style={type.small}>Added by others</Text>
          {adds.others.slice(0, OTHERS).map((film) => row(film, false))}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.sm, color: colors.text, paddingHorizontal: 16, paddingVertical: 13, fontSize: 16, minWidth: 0 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: 6, backgroundColor: colors.cardHigh },
  list: { gap: 8, marginTop: 4 },
  own: { paddingVertical: 8, paddingRight: 8 },
  ownTitle: { fontFamily: print, fontSize: 16, lineHeight: 21, color: colors.text },
  who: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  matchTitle: { flex: 1, fontFamily: print, fontSize: 16, color: colors.text },
  ask: { ...type.body, color: colors.text }
})
