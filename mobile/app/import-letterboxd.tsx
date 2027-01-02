import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Button, Card, Toggle } from '../components/ui'
import { apiFetch } from '../lib/api'
import { useAuth } from '../lib/auth'
import { chooserAlwaysAnswers } from '../lib/fileChooser'
import type { ImportResult } from '../lib/importedFilms'
import { lastImportNow, loadLastImport, saveLastImport } from '../lib/lastImport'
import { leave } from '../lib/leave'
import { forgetPickedCopy } from '../lib/pickedFile'
import {
  IMPORT_PARTS,
  anyPartOn,
  defaultParts,
  readLetterboxdExport,
  selectParts,
  type ImportParts,
  type LetterboxdImport
} from '../lib/letterboxd'
import { refreshWatchlist } from '../lib/watchlist'
import { colors, fonts, type } from '../lib/theme'

type Step =
  | { name: 'start'; error?: string }
  | { name: 'ready'; data: LetterboxdImport; parts: ImportParts; error?: string }
  | { name: 'importing'; data: LetterboxdImport; parts: ImportParts }
  | { name: 'done'; result: ImportResult; listed: number }

const FAQ = [
  {
    q: 'Will it change anything already here?',
    a: 'No. A film you already answered keeps your answer, diary days you already logged aren’t added again, and films already on your watchlist stay as they are. Only new things are added.'
  },
  {
    q: 'What if I import twice?',
    a: 'Nothing is added twice. Rate more on Letterboxd, export again and import: only the new films come in.'
  },
  {
    q: 'How do stars become answers?',
    a: '3½ stars or more, or a heart: liked it. 2 stars or less: didn’t like it. 2½ to 3 stars: seen it, so-so, which counts as watched but never as liked or not.'
  },
  {
    q: 'What leaves my phone?',
    a: 'Only film names, years, stars, hearts and dates. Reviews, tags, lists and everything else in the export stay on your phone.'
  },
  {
    q: 'Why were some films skipped?',
    a: 'TwoTickets doesn’t have every film yet. Films it can’t find are listed after the import, and nothing else happens to them.'
  },
  {
    q: 'Can I change an imported answer?',
    a: 'Yes. After importing, open your imported films and long press any film to change its answer, your watchlist, or log a viewing.'
  }
]

const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// Bring your Letterboxd history: the member downloads their own export from Letterboxd and picks it here.
// The file is read on the phone; only names, years, stars and dates are sent.
export default function ImportLetterboxdScreen() {
  const { user } = useAuth()
  const owner = user?.id ?? null
  const [step, setStep] = useState<Step>({ name: 'start' })
  const [lastCount, setLastCount] = useState<number | null>(() => lastImportNow(owner)?.films.length ?? null)
  const [reading, setReading] = useState(false)
  // React state updates a frame late; these stop a double tap from picking or importing twice.
  const picking = useRef(false)
  const sending = useRef(false)

  useEffect(() => {
    let live = true
    loadLastImport(owner).then((saved) => {
      if (live) setLastCount(saved ? saved.films.length : null)
    })
    return () => {
      live = false
    }
  }, [owner])

  async function pick() {
    if (picking.current) return
    picking.current = chooserAlwaysAnswers
    setReading(chooserAlwaysAnswers)
    let copy = ''
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'text/csv', 'text/comma-separated-values', 'application/octet-stream', '*/*'], copyToCacheDirectory: true })
      if (picked.canceled || !picked.assets?.[0]) return
      picking.current = true
      setReading(true)
      const asset = picked.assets[0]
      copy = asset.uri
      if (asset.size && asset.size > 25 * 1024 * 1024) throw new Error('That file is too big to be a Letterboxd export.')
      // The web build has no file system: the picked file is a blob URL there.
      const bytes = Platform.OS === 'web' ? new Uint8Array(await (await fetch(asset.uri)).arrayBuffer()) : await new File(asset.uri).bytes()
      const data = readLetterboxdExport(bytes, asset.name)
      setStep({ name: 'ready', data, parts: defaultParts(data) })
    } catch (err) {
      setStep({ name: 'start', error: err instanceof Error ? err.message : 'Could not read that file.' })
    } finally {
      if (copy) forgetPickedCopy(copy)
      picking.current = false
      setReading(false)
    }
  }

  async function runImport(data: LetterboxdImport, parts: ImportParts) {
    if (sending.current || !owner || !anyPartOn(data, parts)) return
    sending.current = true
    setStep({ name: 'importing', data, parts })
    try {
      const res = await apiFetch<{ result: ImportResult }>('/movies/import/letterboxd', {
        method: 'POST',
        body: JSON.stringify(selectParts(data, parts))
      })
      // Kept on the phone for this account, so the list can be opened again later.
      const films = res.result.films
      if (films) {
        saveLastImport(owner, films)
        setLastCount(films.length)
      }
      setStep({ name: 'done', result: res.result, listed: films?.length ?? 0 })
      refreshWatchlist().catch(() => null)
    } catch (err) {
      // Keep the file read and the switches as they were, so the member can try again; importing twice
      // never adds anything twice.
      setStep({ name: 'ready', data, parts, error: err instanceof Error ? err.message : 'Could not import. Check your connection and try again.' })
    } finally {
      sending.current = false
    }
  }

  const setPart = (key: keyof ImportParts, on: boolean) =>
    setStep((s) => (s.name === 'ready' ? { ...s, parts: { ...s.parts, [key]: on } } : s))

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={type.h2}>Bring your Letterboxd films</Text>
      <Text style={type.body}>
        Your ratings, liked films, diary and watchlist come with you, so your matches start from everything you&apos;ve already watched.
      </Text>

      {step.name === 'start' ? (
        <>
          <Card style={{ gap: 8 }}>
            <Text style={styles.stepTitle}>1. Get your export from Letterboxd</Text>
            <Text style={type.small}>On letterboxd.com, open Settings → Data → Export your data. Letterboxd emails you a ZIP file. Save it to your phone.</Text>
            <Text style={styles.stepTitle}>2. Pick that ZIP here</Text>
            <Text style={type.small}>It&apos;s read on your phone. Only film names, years, stars and dates are sent; your reviews and tags stay on your phone.</Text>
          </Card>
          {step.error ? <Text style={styles.error} accessibilityRole="alert">{step.error}</Text> : null}
          <Button title="Pick the export file" icon="folder-open-outline" onPress={pick} loading={reading} disabled={reading} />
          {lastCount ? (
            <Button title={`See your last import (${counted(lastCount, 'film')})`} variant="ghost" icon="list-outline" onPress={() => router.push('/imported-films')} />
          ) : null}
          <Faq />
          <Text style={styles.disclaimer}>TwoTickets isn&apos;t affiliated with or endorsed by Letterboxd. Letterboxd is a trademark of Letterboxd Limited.</Text>
        </>
      ) : null}

      {step.name === 'ready' || step.name === 'importing' ? (
        <>
          <Card style={{ gap: 4 }}>
            <Text style={styles.stepTitle}>Found in your export</Text>
            <Text style={type.small}>Switch off anything you don&apos;t want to bring.</Text>
            {IMPORT_PARTS.map(({ key, label, hint }) => {
              const count = step.data[key].length
              return (
                <View key={key} style={styles.part}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.partTitle}>
                      {label} <Text style={styles.partCount}>{count}</Text>
                    </Text>
                    <Text style={type.small}>{count ? hint : 'None in this file'}</Text>
                  </View>
                  <Toggle
                    value={step.parts[key] && count > 0}
                    onValueChange={(on) => setPart(key, on)}
                    disabled={count === 0 || step.name === 'importing'}
                    accessibilityLabel={`Import ${label.toLowerCase()}, ${count}`}
                  />
                </View>
              )
            })}
            <Text style={[type.small, { marginTop: 6 }]}>
              3½ stars or more, or a heart, counts as liked it; 2 stars or less as didn&apos;t; 2½–3 stars as seen it, so-so. Anything you already have in TwoTickets stays as it is.
            </Text>
          </Card>
          {step.name === 'ready' && step.error ? <Text style={styles.error} accessibilityRole="alert">{step.error}</Text> : null}
          <Button
            title="Import"
            icon="download-outline"
            onPress={() => runImport(step.data, step.parts)}
            loading={step.name === 'importing'}
            disabled={step.name === 'importing' || !anyPartOn(step.data, step.parts)}
          />
          {!anyPartOn(step.data, step.parts) ? <Text style={type.small}>Switch on at least one part to import.</Text> : null}
          <Button title="Pick another file" variant="ghost" onPress={pick} disabled={step.name === 'importing' || reading} />
          <Faq />
        </>
      ) : null}

      {step.name === 'done' ? (
        <>
          <Card style={{ gap: 6 }}>
            <Text style={styles.stepTitle}>Imported</Text>
            <Text style={type.body}>
              {counted(step.result.rated, 'rating')} ({step.result.liked} liked, {step.result.disliked} not for you) · {counted(step.result.logged, 'diary entry', 'diary entries')} · {step.result.watchlisted} on your watchlist
            </Text>
            {step.result.diaryFull ? <Text style={type.small}>Your diary is full, so some older entries were left out.</Text> : null}
            {step.result.watchlistFull ? <Text style={type.small}>Your watchlist is full, so some films were left out.</Text> : null}
            {step.result.notFoundCount ? (
              <Text style={type.small}>
                {step.result.notFoundCount === 1 ? '1 film isn’t in TwoTickets yet, so it was skipped' : `${step.result.notFoundCount} films aren’t in TwoTickets yet, so they were skipped`}: {step.result.notFound.slice(0, 12).join(', ')}
                {step.result.notFoundCount > 12 ? '…' : ''}
              </Text>
            ) : null}
          </Card>
          {step.listed ? (
            <Button title={`See your imported films (${step.listed})`} icon="list-outline" onPress={() => router.push('/imported-films')} />
          ) : null}
          <Button title="Done" variant={step.listed ? 'ghost' : 'primary'} icon="checkmark" onPress={() => leave(router, '/diary')} />
        </>
      ) : null}
    </ScrollView>
  )
}

function Faq() {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <View style={styles.faq}>
      <Text style={styles.stepTitle}>Questions</Text>
      {FAQ.map((item, i) => {
        const isOpen = open === i
        return (
          <View key={item.q} style={styles.faqItem}>
            <Pressable
              onPress={() => setOpen(isOpen ? null : i)}
              accessibilityRole="button"
              aria-expanded={isOpen}
              style={({ pressed }) => [styles.faqQ, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.faqQText}>{item.q}</Text>
              <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.faint} />
            </Pressable>
            {isOpen ? <Text style={[type.small, styles.faqA]}>{item.a}</Text> : null}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  part: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  partTitle: { fontFamily: fonts.semi, color: colors.text, fontSize: 15 },
  partCount: { color: colors.faint, fontFamily: fonts.body },
  faq: { gap: 2, marginTop: 6 },
  faqItem: { borderBottomWidth: 1, borderBottomColor: colors.border },
  faqQ: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  faqQText: { flex: 1, color: colors.text, fontSize: 15 },
  faqA: { paddingBottom: 12 },
  disclaimer: { color: colors.faint, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 4 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 48, gap: 14 },
  stepTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 15 },
  error: { color: colors.red, fontSize: 14 }
})
