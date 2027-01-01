import { useEffect, useRef, useState } from 'react'
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent, type ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button } from '../ui'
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

// "Want to add anything?": finds a film on our list as they type, in any spelling. Any other title is looked up (is there
// such a film, of 2026, and how is it spelled?) and then there for the next person too. What nobody knows, or what can't be
// looked up now, is taken as typed, for this person only (lib/topTen/adding.ts).
export function AddFilm({ films, others, picked, onAdd, onGrow }: { films: TicketFilm[]; others: SharedFilm[]; picked: number[]; onAdd: (film: Own) => void; onGrow: (within: number) => void }) {
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState('')
  const [step, setStep] = useState<Adding>({ at: 'typing' })
  // Goes up with every letter and every film added: an answer to an earlier question is then too late.
  const turn = useRef(0)
  useEffect(() => () => { turn.current = -1 }, [])
  const title = typed.replace(/\s+/g, ' ').trim()
  const matches = step.at === 'typing' ? findFilms(films, title) : []

  function done(said: string) {
    turn.current++
    setStep({ at: 'typing' })
    setTyped('')
    setNote(said)
  }

  async function add(film: Own) {
    const there = films.some((known) => picked.includes(known.id) && sameTitle(known.title, film.title))
    done(there ? `${film.title} is already in.` : `${film.title} is in.`)
    if (!there) onAdd(film)
    if (picked.includes(film.id)) return
    const mine = turn.current
    if ((await shareFilm(film.id)) && mine === turn.current && !there) setNote(`${film.title} is in, and there for the next person too.`)
  }

  // A film nobody else has gets a number below zero, so it never turns up in a link.
  function keep(as: string, said: string) {
    done(said)
    onAdd({ id: Math.min(0, ...films.map((f) => f.id)) - 1, title: as })
  }

  async function check() {
    if (!title || step.at === 'checking') return
    Keyboard.dismiss()
    const known = findFilms(films, title)[0]
    if (known && sameTitle(known.title, title)) return add(known)
    const mine = ++turn.current
    setNote('')
    setStep({ at: 'checking', title })
    const next = outcome(title, await lookUp(title), films)
    if (mine !== turn.current) return
    if ('add' in next) return add(next.add)
    if ('ask' in next) return setStep(next.ask)
    keep(next.keep, next.checked ? `${next.keep} is in, just for you. We know no 2026 film by that name: is it spelled right?` : `${next.keep} is in, just for you. We couldn’t check it right now.`)
  }

  const row = (film: TicketFilm) => {
    const there = picked.includes(film.id)
    return (
      <Pressable key={film.id} onPress={() => add(film)} accessibilityRole="button" accessibilityLabel={there ? `${film.title}, already in` : `Add ${film.title}`} style={({ pressed }) => [styles.match, pressed && { opacity: 0.7 }]}>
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
      <View style={styles.row}>
        <TextInput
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
        <Button title="Add" size="md" onPress={check} disabled={!title} loading={step.at === 'checking'} />
      </View>
      {matches.map(row)}
      {step.at === 'checking' && <Text style={type.small} accessibilityLiveRegion="polite">Checking the year and the spelling…</Text>}
      {step.at === 'asking' && (
        <>
          <Text style={styles.ask} accessibilityRole="alert">
            {step.elsewhere ? `${step.elsewhere.title} is from ${step.elsewhere.year}, not 2026. ` : ''}
            {step.films.length ? (step.elsewhere ? 'Did you mean one of these?' : 'Is it one of these?') : ''}
          </Text>
          {step.films.map(row)}
          <Button title={step.films.length ? 'No, add mine just for me' : 'Add it anyway, just for me'} variant="secondary" size="md" onPress={() => keep(step.title, `${step.title} is in, just for you.`)} />
        </>
      )}
      {!!note && <Text style={type.small} accessibilityRole="alert">{note}</Text>}
      {!title && others.length > 0 && (
        <View style={{ gap: 8, marginTop: 4 }}>
          <Text style={type.small}>Added by others</Text>
          {others.slice(0, OTHERS).map(row)}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.sm, color: colors.text, paddingHorizontal: 16, paddingVertical: 13, fontSize: 16, minWidth: 0 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: 6, backgroundColor: colors.cardHigh },
  matchTitle: { flex: 1, fontFamily: print, fontSize: 16, color: colors.text },
  ask: { ...type.body, color: colors.text }
})
