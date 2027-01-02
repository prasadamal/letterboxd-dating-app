import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { keepsPeopleInside, type InAppBrowser } from '../lib/inAppBrowser'
import { addressToOpen, copyText, openInOwnBrowser, stayInThisBrowser } from '../lib/ownBrowser'
import { colors, fonts, type } from '../lib/theme'
import { Step } from './Step'
import { Button, Sheet } from './ui'

// Web version open inside another app (Instagram, Facebook…), where Google signs nobody in: Google's button
// opens this instead (components/GoogleSignIn.tsx). Where the app lets a button lead out to the phone's own browser,
// there is that button. Where it doesn't (Instagram on an iPhone, or any app that ignored the tap), it is the two taps
// in the app's own menu, with an arrow to where that menu is. The link can always be copied.
export function OpenInBrowser({ where, onStay, onClose }: { where: InAppBrowser | null; onStay: () => void; onClose: () => void }) {
  // The app whose button was tapped here without anything happening. The next time the panel opens, the button gets another try.
  const [ignoredBy, setIgnoredBy] = useState<InAppBrowser | null>(null)
  const byHand = Boolean(where) && (ignoredBy === where || keepsPeopleInside(where!))
  return (
    <Sheet visible={Boolean(where)} onClose={onClose} above={byHand ? <MenuIsHere /> : null}>
      {where && <WayOut where={where} byHand={byHand} onIgnored={() => setIgnoredBy(where)} onStay={onStay} />}
    </Sheet>
  )
}

function WayOut({ where, byHand, onIgnored, onStay }: { where: InAppBrowser; byHand: boolean; onIgnored: () => void; onStay: () => void }) {
  const browser = where.phone === 'iphone' ? 'Safari' : 'your browser'
  const app = where.app ?? 'this app'
  const [address] = useState(() => addressToOpen())
  const [copied, setCopied] = useState<boolean | null>(null)
  return (
    <View style={styles.card}>
      <Text style={type.h2} accessibilityRole="header">Open TwoTickets in {browser}</Text>
      <Text style={type.body}>
        You’re inside {where.app ?? 'another app'}, and Google doesn’t sign people in from there. {byHand ? 'Two taps:' : `In ${browser} it works.`}
      </Text>
      {byHand ? (
        <View style={styles.steps}>
          <Step n={1} icon="ellipsis-horizontal" text="Tap the three dots at the top right." />
          <Step n={2} icon="open-outline" text={where.phone === 'iphone' ? 'Tap “Open in external browser”. Some phones say “Open in Safari”.' : 'Tap “Open in external browser”. Some phones say “Open in Chrome”.'} />
        </View>
      ) : (
        <Button
          title={`Open in ${browser}`}
          icon="open-outline"
          onPress={async () => {
            if (!(await openInOwnBrowser(address, where.phone))) onIgnored()
          }}
          style={{ marginTop: 4 }}
        />
      )}
      <Button
        title={copied ? `Copied. Paste it in ${browser}` : byHand ? 'Or copy the link' : 'Copy the link'}
        icon={copied ? 'checkmark' : 'copy-outline'}
        variant="secondary"
        onPress={async () => setCopied(await copyText(address))}
      />
      {copied === false && (
        <Text style={type.small} selectable>
          {address}
        </Text>
      )}
      {byHand && <Text style={type.small}>{app} doesn’t let a button open {browser}, so it takes its own menu.</Text>}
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

/** At the top right of the page, right under the app's own three dots. For the eye only: the first step says the same. */
function MenuIsHere() {
  return (
    <View style={styles.here} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ionicons name="arrow-up" size={34} color={colors.lime} style={{ marginRight: 8 }} />
      <Text style={styles.hereText}>Tap ⋯ up here</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  steps: { gap: 8 },
  // Room around the words, so they are easy to tap in a browser (hitSlop only works in the phone app).
  stay: { alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 9 },
  stayText: { color: colors.faint, fontSize: 13, textDecorationLine: 'underline' },
  here: { position: 'absolute', top: 6, right: 12, alignItems: 'flex-end', gap: 2 },
  hereText: { fontFamily: fonts.bold, fontSize: 16, color: colors.onLime, backgroundColor: colors.lime, borderRadius: 18, overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 8 }
})
