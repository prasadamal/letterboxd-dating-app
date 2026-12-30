import { useEffect, useRef, useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'
import { haptic } from '../lib/haptics'
import { secureStorage } from '../lib/session'
import { colors, fonts, radii, type } from '../lib/theme'
import type { FilmLevel } from '../lib/types'
import { Button } from './ui'

// The last level this phone celebrated, so the ticket shows once per level and never again on reopening Today.
const SEEN_KEY = 'twotickets_level_celebrated'

/**
 * The moment a rating crosses into a new level: a ticket with the level's name and what it gives the profile. Shown
 * once per level on this device; LevelLine on Today stays as the quiet record of it.
 */
export function LevelUpTicket({ level, isNew, onSeeProfile }: { level: FilmLevel | null | undefined; isNew: boolean; onSeeProfile: () => void }) {
  const [shown, setShown] = useState(false)
  const checked = useRef<string | null>(null)

  useEffect(() => {
    if (!level || !isNew || checked.current === level.key) return
    checked.current = level.key
    let live = true
    secureStorage
      .getItem(SEEN_KEY)
      .then((seen) => {
        if (!live || seen === level.key) return
        setShown(true)
        haptic.success()
        secureStorage.setItem(SEEN_KEY, level.key).catch(() => null)
      })
      .catch(() => null)
    return () => {
      live = false
    }
  }, [level, isNew])

  if (!level) return null
  const close = () => setShown(false)
  return (
    <Modal visible={shown} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.ticket} accessible accessibilityLabel={`New level: ${level.name}, level ${level.number}`}>
          <Text style={styles.kicker}>Level up · Admit one</Text>
          <Text style={styles.number}>{level.number}</Text>
          <Text style={styles.name}>
            {level.emoji} {level.name}
          </Text>
          <View style={styles.perf} />
          <Text style={styles.body}>
            {level.count} films seen.{level.next ? ` Next: ${level.next.name} at ${level.next.at}.` : ' The highest level there is.'}
          </Text>
        </View>
        <View style={styles.actions}>
          <Button
            title="See my profile"
            size="md"
            onPress={() => {
              close()
              onSeeProfile()
            }}
          />
          <Button title="Keep going" variant="secondary" size="md" onPress={close} />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,9,14,0.88)', alignItems: 'center', justifyContent: 'center', padding: 28, gap: 24 },
  ticket: { width: '100%', maxWidth: 320, backgroundColor: colors.purple, borderRadius: radii.lg, padding: 22, alignItems: 'center' },
  kicker: { ...type.label, color: colors.bg, opacity: 0.75 },
  number: { fontFamily: fonts.fun, fontSize: 72, lineHeight: 80, color: colors.bg },
  name: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, color: colors.bg, textAlign: 'center' },
  perf: { alignSelf: 'stretch', borderTopWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(23,21,29,0.35)', marginVertical: 16 },
  body: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 21, color: colors.bg, textAlign: 'center' },
  actions: { width: '100%', maxWidth: 320, gap: 10 }
})
