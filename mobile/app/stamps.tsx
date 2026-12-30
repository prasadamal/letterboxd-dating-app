import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StampMark } from '../components/Stamps'
import { Button, Notice, ProgressBar, Sheet, Toggle } from '../components/ui'
import { apiFetch } from '../lib/api'
import { stampCount, stampGroups, stampNextLine, stampProgress, stampTitle } from '../lib/filmStamps'
import { colors, fonts, radii, type } from '../lib/theme'
import type { Stamp, StampBadge, TasteStats } from '../lib/types'

const MAX_PINS = 3

// The stamp book: every stamp you hold or are on the way to, by cinema, director, decade, genre and habit. Tap one for
// how close the next tier is, and pin up to three for others to see.
export default function StampsScreen() {
  const insets = useSafeAreaInsets()
  const [stats, setStats] = useState<TasteStats | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Stamp | null>(null)
  const [pins, setPins] = useState<string[]>([])
  const [pinError, setPinError] = useState('')
  // One pin change at a time: a quick second tap must not race the first.
  const saving = useRef(false)
  const [busy, setBusy] = useState(false)
  const request = useRef(0)

  const load = useCallback(async () => {
    const id = ++request.current
    try {
      const data = await apiFetch<{ stats: TasteStats }>('/users/taste-stats')
      if (id !== request.current) return
      setStats(data.stats)
      setPins(data.stats.stampPins || [])
      setError('')
    } catch (err) {
      if (id === request.current) setError(err instanceof Error ? err.message : 'Couldn’t load your stamps')
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      load()
    }, [load])
  )

  async function togglePin(stamp: Stamp, on: boolean) {
    if (saving.current) return
    const next = on ? [...pins.filter((k) => k !== stamp.key), stamp.key].slice(-MAX_PINS) : pins.filter((k) => k !== stamp.key)
    saving.current = true
    setBusy(true)
    setPinError('')
    const before = pins
    setPins(next)
    try {
      const saved = await apiFetch<{ pins: string[]; shown: StampBadge[] }>('/users/stamp-pins', { method: 'PUT', body: JSON.stringify({ keys: next }) })
      setPins(saved.pins)
      setStats((s) => (s ? { ...s, stampPins: saved.pins, shownStamps: saved.shown } : s))
    } catch (err) {
      setPins(before)
      setPinError(err instanceof Error ? err.message : 'Couldn’t save that. Try again.')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  const stamps = stats?.stamps || []
  const held = stamps.filter((s) => s.tier).length

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 32 }]}>
      {!stats && !error && <ActivityIndicator color={colors.lime} style={{ marginTop: 40 }} />}
      {!!error && (
        <View style={{ gap: 12 }}>
          <Text style={styles.error}>{error}</Text>
          <Button title="Try again" icon="refresh" variant="secondary" size="md" onPress={load} />
        </View>
      )}
      {stats && (
        <>
          <Text style={type.body}>
            {held ? `${held} earned. ` : ''}Every film you’ve seen counts once: liked, didn’t like or so-so. “Not seen” doesn’t.
          </Text>
          {!stamps.length && <Notice tone="brand" text="Rate a few films you’ve seen and your first stamps appear here." />}
          {stampGroups(stamps).map((group) => (
            <View key={group.group} style={{ gap: 10 }}>
              <Text style={type.h3}>{group.title}</Text>
              <View style={styles.grid}>
                {group.stamps.map((s) => (
                  <View key={s.key} style={styles.place}>
                    <Pressable
                      onPress={() => {
                        setPinError('')
                        setOpen(s)
                      }}
                      style={({ pressed }) => [styles.cell, pressed && { opacity: 0.85 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`${stampTitle(s)}${s.tier ? '' : ', locked'}. ${stampNextLine(s)}`}
                    >
                      <StampMark glyph={s.glyph} tier={s.tier} />
                      <Text style={styles.cellName} numberOfLines={2}>
                        {s.name}
                      </Text>
                      <Text style={styles.cellTier}>{s.tier ? stampTitle(s).slice(s.name.length + 1) : `${s.count} of ${s.next?.at ?? s.count}`}</Text>
                      {pins.includes(s.key) ? <Text style={styles.pinned}>Pinned</Text> : null}
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </>
      )}

      <Sheet visible={Boolean(open)} onClose={() => setOpen(null)}>
        {open ? (
          <View style={{ gap: 12, alignItems: 'stretch' }}>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <StampMark glyph={open.glyph} tier={open.tier} size={84} />
              <Text style={[type.h2, { textAlign: 'center' }]}>{stampTitle(open)}</Text>
              <Text style={[type.small, { textAlign: 'center' }]}>{stampCount(open)}</Text>
            </View>
            <ProgressBar value={stampProgress(open)} label={stampNextLine(open)} />
            <Text style={type.body}>{stampNextLine(open)}.</Text>
            {open.tier ? (
              <View style={styles.pinRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>Pin to my profile</Text>
                  <Text style={type.small}>{pins.includes(open.key) || pins.length < MAX_PINS ? 'Up to three show to others.' : 'Pinning this one unpins your oldest.'}</Text>
                </View>
                <Toggle value={pins.includes(open.key)} onValueChange={(on) => togglePin(open, on)} disabled={busy} accessibilityLabel="Pin to my profile" />
              </View>
            ) : (
              <Text style={type.small}>Locked stamps stay private.</Text>
            )}
            {!!pinError && <Text style={styles.error}>{pinError}</Text>}
            <Button title="Close" variant="secondary" size="md" onPress={() => setOpen(null)} />
          </View>
        ) : null}
      </Sheet>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20, paddingTop: 16, gap: 18, maxWidth: 560, width: '100%', alignSelf: 'center' },
  // Three in a row on every phone, the room between them inside each third: gaps beside percentages made it two on a small one.
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -5 },
  place: { width: '33.33%', padding: 5 },
  cell: { flex: 1, alignItems: 'center', gap: 4, backgroundColor: colors.card, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, paddingVertical: 12, paddingHorizontal: 6 },
  cellName: { fontFamily: fonts.bodyMedium, fontSize: 12.5, lineHeight: 16, color: colors.text, textAlign: 'center' },
  cellTier: { fontFamily: fonts.body, fontSize: 11.5, color: colors.muted },
  pinned: { fontFamily: fonts.semi, fontSize: 11, color: colors.accent },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: radii.md, padding: 12 },
  strong: { fontFamily: fonts.bold, color: colors.text, fontSize: 15 },
  error: { color: colors.red, textAlign: 'center' }
})
