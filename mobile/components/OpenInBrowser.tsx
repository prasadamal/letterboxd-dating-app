import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { InAppBrowser } from '../lib/inAppBrowser'
import { addressFor, copyText, openInOwnBrowser, stayInThisBrowser } from '../lib/ownBrowser'
import { colors, radii, type } from '../lib/theme'
import { Button } from './ui'

// Web version open inside another app (Instagram, Facebook…), where Google signs nobody in: log-in and sign-up show
// this in place of Google's button, before anything is typed. Not every app follows the link out, so there is also
// the link to copy and where to find the app's own way out.
export function OpenInBrowser({ where, page, onStay }: { where: InAppBrowser; page: 'login' | 'signup'; onStay: () => void }) {
  const browser = where.phone === 'iphone' ? 'Safari' : 'your browser'
  const [address] = useState(() => addressFor(page))
  const [copied, setCopied] = useState<boolean | null>(null)
  return (
    <View style={styles.card}>
      <Text style={type.h3}>Open TwoTickets in {browser}</Text>
      <Text style={type.body}>
        You’re inside {where.app ?? 'another app'}, and Google doesn’t sign people in from there. In {browser} it works.
      </Text>
      <Button title={`Open in ${browser}`} icon="open-outline" onPress={() => openInOwnBrowser(address, where.phone)} style={{ marginTop: 4 }} />
      <Button
        title={copied ? `Copied. Paste it in ${browser}` : 'Copy the link'}
        icon={copied ? 'checkmark' : 'copy-outline'}
        variant="secondary"
        onPress={async () => setCopied(await copyText(address))}
      />
      {copied === false && (
        <Text style={type.small} selectable>
          {address}
        </Text>
      )}
      <Text style={type.small}>Didn’t open? Tap ⋯ at the top of this page, then the choice to open it in {browser}.</Text>
      <Pressable
        onPress={() => {
          stayInThisBrowser()
          onStay()
        }}
        accessibilityRole="button"
        style={styles.stay}
      >
        <Text style={styles.stayText}>Try Google here anyway</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: 12, padding: 18, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  // Room around the words, so they are easy to tap in a browser (hitSlop only works in the phone app).
  stay: { alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 9 },
  stayText: { color: colors.faint, fontSize: 13, textDecorationLine: 'underline' }
})
