import * as Apple from 'expo-apple-authentication'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { haptic } from '../lib/haptics'
import type { AppleButtonProps } from './AppleButton'

/**
 * Apple's own button, which it draws and translates itself: as wide, tall and round as the button for Google.
 * `tall`: as the welcome screen's (ChunkyButton.tsx); otherwise as the other screens' (Button in ui.tsx).
 */
export function AppleButton({ onPress, busy = false, disabled = false, tall = false }: AppleButtonProps) {
  const height = tall ? 60 : 54
  const borderRadius = tall ? 22 : height / 2
  if (busy) {
    return (
      <View style={[styles.button, styles.busy, { height, borderRadius }]} accessible accessibilityLabel="Signing in with Apple" aria-busy>
        <ActivityIndicator color="#000000" />
      </View>
    )
  }
  return (
    <View style={disabled && styles.disabled} pointerEvents={disabled ? 'none' : 'auto'}>
      <Apple.AppleAuthenticationButton
        buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={borderRadius}
        style={[styles.button, { height }]}
        onPress={() => {
          haptic.tap()
          onPress()
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  button: { width: '100%' },
  busy: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.45 }
})
