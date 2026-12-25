import * as Apple from 'expo-apple-authentication'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { haptic } from '../lib/haptics'
import type { AppleButtonProps } from './AppleButton'

/** Apple's own button, which it draws and translates itself: as wide, tall and round as "Continue with Google" below it. */
export function AppleButton({ onPress, busy = false, disabled = false }: AppleButtonProps) {
  if (busy) {
    return (
      <View style={[styles.button, styles.busy]} accessible accessibilityLabel="Signing in with Apple" aria-busy>
        <ActivityIndicator color="#000000" />
      </View>
    )
  }
  return (
    <View style={disabled && styles.disabled} pointerEvents={disabled ? 'none' : 'auto'}>
      <Apple.AppleAuthenticationButton
        buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={HEIGHT / 2}
        style={styles.button}
        onPress={() => {
          haptic.tap()
          onPress()
        }}
      />
    </View>
  )
}

const HEIGHT = 54
const styles = StyleSheet.create({
  button: { height: HEIGHT, width: '100%' },
  busy: { borderRadius: HEIGHT / 2, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.45 }
})
