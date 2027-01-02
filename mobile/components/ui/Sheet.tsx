import type { ReactNode } from 'react'
import { Modal, Pressable, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors } from '../../lib/theme'
import { KeyboardRoom, RoomScroll } from './Keyboard'

/** A panel that slides up over the page. A tap beside it or Android's Back closes it. `above`: something at the very top of the page. */
export function Sheet({ visible, onClose, above, children }: { visible: boolean; onClose: () => void; above?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardRoom offset={0} style={[styles.backdrop, { paddingTop: insets.top + 12 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        {above}
        <RoomScroll style={styles.sheet} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 16 }]} bounces={false}>
          {children}
        </RoomScroll>
      </KeyboardRoom>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  // As tall as what's in it, up to the space above the keyboard; then it scrolls. On a computer, no wider than a page.
  sheet: { flexGrow: 0, flexShrink: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: colors.card, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderWidth: 1, borderColor: colors.border },
  body: { padding: 24, gap: 12 }
})
