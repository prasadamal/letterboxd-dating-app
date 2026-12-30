import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { appleEnabled } from '../lib/appleAuth'
import { login, useAuth } from '../lib/auth'
import { haptic } from '../lib/haptics'
import { takeDestination } from '../lib/returnTo'
import { colors, radii, type } from '../lib/theme'
import { SLOW_HINT, useSlowHint } from '../lib/useSlowHint'
import { Button, Sheet } from './ui'

const SUPPORT_EMAIL = 'support@ariyoo.app'

function emailSupport() {
  Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('TwoTickets: help signing in')}`).catch(() => null)
}

/**
 * "Trouble signing in?" on the welcome screen: our address, and "Tester login" (email and password) for app-store
 * reviewers, who can't use someone's Google account. Nothing else opens that form.
 */
export function SignInHelp({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [tester, setTester] = useState(false)
  function close() {
    setTester(false)
    onClose()
  }
  return (
    <Sheet visible={visible} onClose={close}>
      <Text style={type.h2} accessibilityRole="header">
        {tester ? 'Tester login' : 'Trouble signing in?'}
      </Text>
      {tester ? (
        <TesterForm />
      ) : (
        <>
          <Text style={type.body}>
            {appleEnabled
              ? 'New here or coming back, it’s the same button. Use the Apple or Google account you joined with.'
              : 'New here or coming back, it’s the same Google button. If you have more than one Google account, use the one you joined with.'}
          </Text>
          <Button title={`Email ${SUPPORT_EMAIL}`} icon="mail-outline" variant="secondary" onPress={emailSupport} />
          <Button title="Tester login" icon="key-outline" variant="secondary" onPress={() => setTester(true)} />
        </>
      )}
      <Button title="Close" variant="ghost" onPress={close} />
    </Sheet>
  )
}

function TesterForm() {
  const router = useRouter()
  const { setSession } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const slow = useSlowHint(busy)
  // React state lands a frame late: this stops a double tap from logging in twice.
  const working = useRef(false)

  async function submit() {
    if (working.current) return
    working.current = true
    setError('')
    setBusy(true)
    try {
      const data = await login(email.trim(), password)
      await setSession(data.token, data.user, data.platform, data.refreshToken)
      haptic.success()
      const destination = takeDestination()
      router.replace(destination ? (destination as never) : '/(tabs)/home')
    } catch (err) {
      haptic.warning()
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        placeholder="Email"
        maxLength={254}
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <View style={styles.passwordRow}>
        <TextInput
          style={[styles.input, styles.passwordInput]}
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          maxLength={128}
          placeholderTextColor={colors.faint}
          secureTextEntry={!showPassword}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8} accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} style={styles.eye}>
          <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} />
        </Pressable>
      </View>
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {slow && <Text style={type.small} accessibilityLiveRegion="polite">{SLOW_HINT}</Text>}
      <Button title="Log in" loading={busy} onPress={submit} />
    </>
  )
}

const styles = StyleSheet.create({
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text, paddingHorizontal: 16, paddingVertical: 15, fontSize: 16 },
  passwordRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md },
  passwordInput: { flex: 1, borderWidth: 0, backgroundColor: 'transparent' },
  eye: { paddingHorizontal: 14 },
  error: { color: colors.red }
})
