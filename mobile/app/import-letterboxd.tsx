import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { Button, Card } from '../components/ui'
import { apiFetch } from '../lib/api'
import { exportSummary, readLetterboxdExport, type LetterboxdImport } from '../lib/letterboxd'
import { refreshWatchlist } from '../lib/watchlist'
import { colors, fonts, type } from '../lib/theme'

type Result = {
  rated: number
  liked: number
  disliked: number
  logged: number
  watchlisted: number
  diaryFull: boolean
  watchlistFull: boolean
  notFoundCount: number
  notFound: string[]
}

type Step =
  | { name: 'start'; error?: string }
  | { name: 'ready'; data: LetterboxdImport; error?: string }
  | { name: 'importing'; data: LetterboxdImport }
  | { name: 'done'; result: Result }

// Bring your Letterboxd history: the member downloads their own export from Letterboxd and picks it here.
// The file is read on the phone; only names, years, stars and dates are sent.
export default function ImportLetterboxdScreen() {
  const [step, setStep] = useState<Step>({ name: 'start' })
  const [reading, setReading] = useState(false)
  // React state updates a frame late; these stop a double tap from picking or importing twice.
  const picking = useRef(false)
  const sending = useRef(false)

  async function pick() {
    if (picking.current) return
    picking.current = true
    setReading(true)
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'text/csv', 'text/comma-separated-values', 'application/octet-stream', '*/*'], copyToCacheDirectory: true })
      if (picked.canceled || !picked.assets?.[0]) return
      const asset = picked.assets[0]
      if (asset.size && asset.size > 25 * 1024 * 1024) throw new Error('That file is too big to be a Letterboxd export.')
      const bytes = await new File(asset.uri).bytes()
      setStep({ name: 'ready', data: readLetterboxdExport(bytes, asset.name) })
    } catch (err) {
      setStep({ name: 'start', error: err instanceof Error ? err.message : 'Could not read that file.' })
    } finally {
      picking.current = false
      setReading(false)
    }
  }

  async function runImport(data: LetterboxdImport) {
    if (sending.current) return
    sending.current = true
    setStep({ name: 'importing', data })
    try {
      const res = await apiFetch<{ result: Result }>('/movies/import/letterboxd', { method: 'POST', body: JSON.stringify(data) })
      setStep({ name: 'done', result: res.result })
      refreshWatchlist().catch(() => null)
    } catch (err) {
      // Keep the file read so the member can try again; importing twice never adds anything twice.
      setStep({ name: 'ready', data, error: err instanceof Error ? err.message : 'Could not import. Check your connection and try again.' })
    } finally {
      sending.current = false
    }
  }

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
          <Text style={styles.disclaimer}>TwoTickets isn&apos;t affiliated with or endorsed by Letterboxd. Letterboxd is a trademark of Letterboxd Limited.</Text>
        </>
      ) : null}

      {step.name === 'ready' || step.name === 'importing' ? (
        <>
          <Card style={{ gap: 6 }}>
            <Text style={styles.stepTitle}>Found in your export</Text>
            <Text style={type.body}>{exportSummary(step.data)}</Text>
            <Text style={type.small}>
              3½ stars or more, or a heart, counts as liked it; 2 stars or less as didn&apos;t; 2½–3 stars as no strong feeling. Anything you already have in TwoTickets stays as it is.
            </Text>
          </Card>
          {step.name === 'ready' && step.error ? <Text style={styles.error} accessibilityRole="alert">{step.error}</Text> : null}
          <Button title="Import" icon="download-outline" onPress={() => runImport(step.data)} loading={step.name === 'importing'} disabled={step.name === 'importing'} />
          <Button title="Pick another file" variant="ghost" onPress={pick} disabled={step.name === 'importing' || reading} />
        </>
      ) : null}

      {step.name === 'done' ? (
        <>
          <Card style={{ gap: 6 }}>
            <Text style={styles.stepTitle}>Imported</Text>
            <Text style={type.body}>
              {step.result.rated} ratings ({step.result.liked} liked, {step.result.disliked} not for you) · {step.result.logged} diary entries · {step.result.watchlisted} on your watchlist
            </Text>
            {step.result.diaryFull ? <Text style={type.small}>Your diary is full, so some older entries were left out.</Text> : null}
            {step.result.watchlistFull ? <Text style={type.small}>Your watchlist is full, so some films were left out.</Text> : null}
            {step.result.notFoundCount ? (
              <Text style={type.small}>
                {step.result.notFoundCount} films aren&apos;t in TwoTickets yet, so they were skipped: {step.result.notFound.slice(0, 12).join(', ')}
                {step.result.notFoundCount > 12 ? '…' : ''}
              </Text>
            ) : null}
          </Card>
          <Button title="Done" icon="checkmark" onPress={() => router.back()} />
        </>
      ) : null}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  disclaimer: { color: colors.faint, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 4 },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 48, gap: 14 },
  stepTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 15 },
  error: { color: colors.red, fontSize: 14 }
})
