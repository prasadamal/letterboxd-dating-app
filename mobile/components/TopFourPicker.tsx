import { Ionicons } from '@expo/vector-icons'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'
import { apiFetch } from '../lib/api'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii, type } from '../lib/theme'
import { nextKind, pickedAs, removePick, togglePick, topFourBody, topFourComplete, type PickKind, type TopFour } from '../lib/topFour'
import type { FilmItem, TopFilm } from '../lib/types'
import { FilmPicksRow } from './FilmPicksRow'
import { Button, Poster } from './ui'

type Props = {
  picks: TopFour
  onChange: (picks: TopFour) => void
  // Called after the four are saved.
  onSaved: () => Promise<void> | void
}

const KIND_COPY: Record<PickKind, { label: string; icon: 'heart' | 'thumbs-down'; color: string }> = {
  loved: { label: 'Love', icon: 'heart', color: colors.lime },
  hated: { label: 'Can’t stand', icon: 'thumbs-down', color: colors.violet }
}

const toTop = (film: FilmItem | TopFilm): TopFilm => ({
  id: film.id,
  title: film.title,
  year: film.year,
  genres: film.genres,
  origin_language: film.origin_language ?? null,
  poster_url: 'poster_url' in film ? film.poster_url : null
})

// The sign-up's last step: two films you love and two you can't stand, from a random mix of films from
// everywhere (a new mix on Shuffle) or from search. That is the whole taste profile on day one: matching
// leads with these four, whoever and wherever the other person is.
export function TopFourPicker({ picks, onChange, onSaved }: Props) {
  const { width } = useWindowDimensions()
  const [kind, setKind] = useState<PickKind>(nextKind(picks) ?? 'loved')
  const [shuffle, setShuffle] = useState(0)
  // Each answer is kept with what it answers, so a slow one never shows for a newer shuffle or search.
  const [starter, setStarter] = useState<{ shuffle: number; films: TopFilm[] } | null>(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ q: string; films: FilmItem[] } | null>(null)
  const films = starter?.films || []
  const loading = starter?.shuffle !== shuffle
  const q = query.trim()
  const results = q.length >= 2 && found?.q === q ? found.films : []
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // A double tap on Finish must not save twice.
  const busy = useRef(false)

  useEffect(() => {
    let live = true
    apiFetch<{ films: TopFilm[] }>(`/movies/starter-picks?shuffle=${shuffle}`)
      .then((data) => live && setStarter({ shuffle, films: data.films || [] }))
      .catch(() => {
        if (!live) return
        setStarter({ shuffle, films: [] })
        setError('Couldn’t load films. Search instead, or try Shuffle.')
      })
    return () => {
      live = false
    }
  }, [shuffle])

  useEffect(() => {
    if (q.length < 2) return
    let live = true
    const timer = setTimeout(() => {
      apiFetch<{ films: FilmItem[] }>(`/movies/search?q=${encodeURIComponent(q)}`)
        .then((data) => live && setFound({ q, films: data.films || [] }))
        .catch(() => live && setFound({ q, films: [] }))
    }, 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [q])

  const choose = useCallback(
    (film: TopFilm) => {
      const { picks: next, result } = togglePick(picks, kind, film)
      if (result === 'full') {
        haptic.warning()
        setError(kind === 'loved' ? 'You have two films you love. Tap one above to swap it.' : 'You have two you can’t stand. Tap one above to swap it.')
        return
      }
      haptic.select()
      setError('')
      onChange(next)
      // When this list fills up, move on to the other one.
      const upNext = nextKind(next)
      if (result !== 'removed' && upNext && upNext !== kind && next[kind].length >= 2) setKind(upNext)
    },
    [picks, kind, onChange]
  )

  async function save() {
    if (busy.current || !topFourComplete(picks)) return
    busy.current = true
    setSaving(true)
    setError('')
    try {
      await apiFetch('/users/film-picks', { method: 'PUT', body: JSON.stringify(topFourBody(picks)) })
      haptic.success()
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save your four. Try again.')
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const columns = width >= 520 ? 4 : 3
  const posterWidth = Math.floor((Math.min(width, 560) - 48 - (columns - 1) * 10) / columns)
  const left = 4 - picks.loved.length - picks.hated.length
  const list: TopFilm[] = q.length >= 2 ? results.map(toTop) : films

  return (
    <View style={styles.wrap}>
      <FilmPicksRow
        loved={picks.loved}
        hated={picks.hated}
        slots
        onPressSlot={(slotKind) => setKind(slotKind)}
        onRemove={(slotKind, index) => {
          onChange(removePick(picks, slotKind, index))
          setKind(slotKind)
        }}
        disabled={saving}
      />

      <View style={styles.toggle} accessibilityRole="radiogroup">
        {(['loved', 'hated'] as PickKind[]).map((k) => {
          const on = kind === k
          const copy = KIND_COPY[k]
          return (
            <Pressable
              key={k}
              onPress={() => setKind(k)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={[styles.toggleOption, on && { backgroundColor: copy.color }]}
            >
              <Ionicons name={copy.icon} size={14} color={on ? colors.onLime : copy.color} />
              <Text style={[styles.toggleText, on && { color: colors.onLime }]}>
                {copy.label} {picks[k].length}/2
              </Text>
            </Pressable>
          )
        })}
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Any film, director or star, from anywhere"
          placeholderTextColor={colors.faint}
          autoCorrect={false}
          accessibilityLabel="Search films"
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        )}
      </View>

      {!query && (
        <View style={styles.gridHead}>
          <Text style={[type.small, { flex: 1 }]}>A random mix from around the world. Not your kind of film? Shuffle or search.</Text>
          <Button title="Shuffle" icon="shuffle" size="sm" variant="secondary" onPress={() => setShuffle((n) => n + 1)} disabled={loading} />
        </View>
      )}

      {loading && !query ? (
        <ActivityIndicator color={colors.lime} style={{ marginTop: 24 }} />
      ) : (
        <View style={styles.grid}>
          {list.map((film) => {
            const as = pickedAs(picks, film.id)
            const tint = as ? KIND_COPY[as].color : null
            return (
              <Pressable
                key={film.id}
                onPress={() => choose(film)}
                disabled={saving}
                accessibilityRole="button"
                accessibilityState={{ selected: Boolean(as) }}
                accessibilityLabel={`${film.title}${film.year ? `, ${film.year}` : ''}${as ? `, picked as ${as === 'loved' ? 'love' : 'can’t stand'}` : ''}`}
                style={({ pressed }) => [{ width: posterWidth }, pressed && { opacity: 0.85 }]}
              >
                <View>
                  <Poster film={{ ...film, origin_language: film.origin_language ?? undefined }} width={posterWidth} />
                  {tint && <View pointerEvents="none" style={[styles.ring, { borderColor: tint }]} />}
                  {as && (
                    <View style={[styles.mark, { backgroundColor: tint as string }]}>
                      <Ionicons name={KIND_COPY[as].icon} size={13} color={colors.onLime} />
                    </View>
                  )}
                </View>
                <Text style={styles.filmTitle} numberOfLines={2}>
                  {film.title}
                </Text>
                {!!film.origin_language && film.origin_language !== 'English' && <Text style={styles.filmMeta}>{film.origin_language}</Text>}
              </Pressable>
            )
          })}
          {q.length >= 2 && found?.q === q && !results.length && <Text style={type.small}>Nothing yet. Try the original title, a director or a star.</Text>}
        </View>
      )}

      {!!error && <Text style={styles.error}>{error}</Text>}

      <Button
        title={left ? `Pick ${left} more` : 'Finish'}
        icon={left ? undefined : 'checkmark'}
        onPress={save}
        loading={saving}
        disabled={Boolean(left)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  toggle: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radii.pill, padding: 4, borderWidth: 1, borderColor: colors.border },
  toggleOption: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: radii.pill },
  toggleText: { fontFamily: fonts.semi, fontSize: 14, color: colors.text },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 },
  search: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 13, fontFamily: 'Inter_400Regular' },
  gridHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  ring: { position: 'absolute', top: -3, left: -3, right: -3, bottom: -3, borderWidth: 3, borderRadius: radii.sm + 3 },
  mark: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  filmTitle: { color: colors.text, fontSize: 12, marginTop: 6, fontFamily: 'Inter_400Regular' },
  filmMeta: { color: colors.faint, fontSize: 11 },
  error: { color: colors.red }
})
