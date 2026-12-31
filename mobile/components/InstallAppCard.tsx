import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { dismissInstallCard, installCardDismissed, promptInstall, useInstallHelp, type InstallHelp } from '../lib/installApp'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii, type } from '../lib/theme'
import { Button, Card, type IconName } from './ui'

// Web version only: how to put TwoTickets on the Home Screen, where it opens full screen like the phone app.
// Phone builds (and the web version once it's on the Home Screen) render nothing.
// - "today": a card on Today that can be put away for good with "Not now".
// - "settings": the same help, always there, in Settings.
export function InstallAppCard({ place }: { place: 'today' | 'settings' }) {
  const help = useInstallHelp()
  const [hidden, setHidden] = useState(() => place === 'today' && installCardDismissed())
  if (!help || hidden) return null
  const close = () => {
    dismissInstallCard()
    setHidden(true)
  }
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Image source={require('../assets/brand-mark.png')} style={styles.mark} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.h3}>Put TwoTickets on your Home Screen</Text>
          <Text style={type.small}>It opens full screen like an app, straight onto today’s films.</Text>
        </View>
        {place === 'today' && (
          <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Not now">
            <Ionicons name="close" size={20} color={colors.faint} />
          </Pressable>
        )}
      </View>
      <Steps help={help} />
    </Card>
  )
}

function Steps({ help }: { help: InstallHelp }) {
  const [asking, setAsking] = useState(false)
  if (help.kind === 'prompt') {
    return (
      <Button
        title="Add to Home Screen"
        icon="download-outline"
        size="md"
        loading={asking}
        onPress={async () => {
          setAsking(true)
          if (await promptInstall()) haptic.success()
          setAsking(false)
        }}
      />
    )
  }
  if (help.kind === 'ios-other-browser') {
    return (
      <View style={styles.steps}>
        <Step n={1} icon="compass-outline" text="Open this page in Safari (in the ⋯ menu, Open in Safari)." />
        <Step n={2} icon="share-outline" text="Tap Share, then Add to Home Screen." />
      </View>
    )
  }
  if (help.kind === 'ios') {
    return (
      <View style={styles.steps}>
        <Step n={1} icon="share-outline" text="Tap Share. In Safari it’s in the toolbar or under ⋯." />
        <Step n={2} icon="add-circle-outline" text="Choose Add to Home Screen, then Add." />
      </View>
    )
  }
  return (
    <View style={styles.steps}>
      <Step n={1} icon="ellipsis-vertical" text="Open your browser’s menu (⋮)." />
      <Step n={2} icon="phone-portrait-outline" text="Tap Add to Home screen or Install app." />
    </View>
  )
}

function Step({ n, icon, text }: { n: number; icon: IconName; text: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.num}>
        <Text style={styles.numText}>{n}</Text>
      </View>
      <Text style={[type.small, styles.stepText]}>{text}</Text>
      <Ionicons name={icon} size={20} color={colors.soft} />
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  mark: { width: 44, height: Math.round(44 * (440 / 480)) },
  steps: { gap: 10 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.cardHigh, borderRadius: radii.md, paddingHorizontal: 12, paddingVertical: 10 },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.bold, fontSize: 12, color: colors.onLime },
  stepText: { flex: 1, color: colors.text }
})
