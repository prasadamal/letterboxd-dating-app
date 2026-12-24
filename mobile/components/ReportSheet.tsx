import { Ionicons } from '@expo/vector-icons'
import { useRef, useState } from 'react'
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { apiFetch } from '../lib/api'
import { colors, fonts } from '../lib/theme'
import { KeyboardRoom } from './ui'

// Must match the reasons the API (and the reports table) accept.
const REASONS = [
  { value: 'harassment', label: 'Harassment or hate' },
  { value: 'inappropriate', label: 'Inappropriate photo or message' },
  { value: 'underage', label: 'May be under 18, or child safety' },
  { value: 'fake_profile', label: 'Fake profile' },
  { value: 'spam', label: 'Spam or scam' },
  { value: 'other', label: 'Something else' }
] as const

type Props = {
  visible: boolean
  userId: string
  userName?: string
  onClose: () => void
  onReported: (blocked: boolean) => void
}

export function ReportSheet({ visible, userId, userName, onClose, onReported }: Props) {
  const insets = useSafeAreaInsets()
  const [reason, setReason] = useState<(typeof REASONS)[number]['value'] | null>(null)
  const [details, setDetails] = useState('')
  const [block, setBlock] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [gone, setGone] = useState(false)
  // A double tap must not file two reports (React state lands a frame late).
  const busy = useRef(false)

  function reset() {
    setReason(null)
    setDetails('')
    setBlock(true)
    setError('')
  }

  async function submit() {
    if (!reason || busy.current) return
    busy.current = true
    setSending(true)
    setError('')
    try {
      await apiFetch('/safety/report', {
        method: 'POST',
        body: JSON.stringify({ userId, reason, details: details.trim() || undefined, block })
      })
      reset()
      if (Platform.OS === 'web') {
        // The sheet slides away before the screen hears of it (react-native-web takes 250 ms). Then the browser gives the
        // focus back to the button that opened the sheet, which scrolled the page down from "Thanks for reporting".
        setGone(true)
        await new Promise((done) => setTimeout(done, 350))
        setGone(false)
      }
      onReported(block)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send report')
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  function close() {
    reset()
    onClose()
  }

  return (
    <Modal visible={visible && !gone} transparent animationType="slide" onRequestClose={close}>
      <KeyboardRoom offset={0} style={[styles.backdrop, { paddingTop: insets.top + 12 }]}>
        <ScrollView style={styles.sheet} contentContainerStyle={[styles.sheetBody, { paddingBottom: insets.bottom + 16 }]} keyboardShouldPersistTaps="handled" bounces={false}>
          <Text style={styles.title}>Report {userName || 'this person'}</Text>
          <Text style={styles.sub}>Reports are confidential. Our team reviews every report within 24 hours.</Text>
          {REASONS.map((item) => (
            <Pressable
              key={item.value}
              style={[styles.option, reason === item.value && styles.optionOn]}
              onPress={() => setReason(item.value)}
              accessibilityRole="radio"
              aria-checked={reason === item.value}
            >
              <Text style={styles.optionText}>{item.label}</Text>
            </Pressable>
          ))}
          <TextInput
            style={styles.input}
            value={details}
            onChangeText={setDetails}
            placeholder="Anything else we should know? (optional)"
            placeholderTextColor={colors.muted}
            multiline
            maxLength={1000}
          />
          <Pressable style={styles.blockRow} onPress={() => setBlock((value) => !value)} accessibilityRole="checkbox" aria-checked={block}>
            <View style={[styles.checkbox, block && styles.checkboxOn]}>{block && <Ionicons name="checkmark" size={14} color={colors.onLime} />}</View>
            <Text style={styles.optionText}>Also block, so you won&apos;t see each other again</Text>
          </Pressable>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Pressable style={[styles.primary, (!reason || sending) && { opacity: 0.5 }]} disabled={!reason || sending} onPress={submit} accessibilityRole="button">
            {sending ? <ActivityIndicator color={colors.onLime} /> : <Text style={styles.primaryText}>Send report</Text>}
          </Pressable>
          <Pressable style={styles.cancel} onPress={close} accessibilityRole="button">
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </ScrollView>
      </KeyboardRoom>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  // As tall as what's in it, up to the space above the keyboard; then it scrolls. On a computer, no wider than a page.
  sheet: { flexGrow: 0, flexShrink: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: colors.card, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderWidth: 1, borderColor: colors.border },
  sheetBody: { padding: 20, gap: 8 },
  title: { fontFamily: fonts.display, color: colors.text, fontSize: 24, letterSpacing: -0.5 },
  sub: { color: colors.muted, marginBottom: 6 },
  option: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14 },
  optionOn: { borderColor: colors.lime, backgroundColor: 'rgba(255,113,91,0.08)' },
  optionText: { color: colors.text, flexShrink: 1 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, color: colors.text, minHeight: 64, textAlignVertical: 'top' },
  blockRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: colors.lime, borderColor: colors.lime },
  error: { color: colors.error },
  primary: { backgroundColor: colors.lime, borderRadius: 999, paddingVertical: 16, alignItems: 'center', marginTop: 4 },
  primaryText: { fontFamily: fonts.bold, color: colors.onLime, fontSize: 16 },
  cancel: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { color: colors.muted }
})
