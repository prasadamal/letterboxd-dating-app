import { Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button } from '../components/ui'
import { ApiError } from '../lib/api'
import { googleSignIn, login, useAuth } from '../lib/auth'
import { getGoogleIdToken, googleEnabled } from '../lib/googleAuth'
import { haptic } from '../lib/haptics'
import { colors, fonts, radii, type } from '../lib/theme'

// Testing builds: sign in with Google, or with the email and password of an existing account. Email
// sign-up, password reset and email verification are off until email sending is set up.
export default function LoginScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { setSession } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'email' | 'google' | null>(null)
  // React state lands a frame late: this stops a double tap from signing in twice.
  const working = useRef(false)

  async function finish(data: Awaited<ReturnType<typeof login>>) {
    await setSession(data.token, data.user, data.platform, data.refreshToken)
    haptic.success()
    router.replace('/(tabs)/home')
  }

  async function submit() {
    if (working.current) return
    working.current = true
    setError('')
    setBusy('email')
    try {
      await finish(await login(email.trim(), password))
    } catch (err) {
      haptic.warning()
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      working.current = false
      setBusy(null)
    }
  }

  async function withGoogle() {
    if (working.current) return
    working.current = true
    setError('')
    setBusy('google')
    try {
      const idToken = await getGoogleIdToken()
      if (!idToken) return
      await finish(await googleSignIn(idToken))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NEEDS_SIGNUP') {
        // New to TwoTickets: a few questions first, then Google again to create the account.
        router.replace({ pathname: '/signup', params: { via: 'google' } })
        return
      }
      haptic.warning()
      setError(err instanceof Error ? err.message : 'Could not sign in with Google')
    } finally {
      working.current = false
      setBusy(null)
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={[styles.body, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={[type.h1, { marginTop: 12 }]}>Welcome back 🍿</Text>
        <Text style={type.body}>Today&apos;s films are waiting.</Text>

        {googleEnabled && (
          <>
            <Button title="Continue with Google" icon="logo-google" variant="secondary" loading={busy === 'google'} disabled={busy !== null} onPress={withGoogle} style={{ marginTop: 8 }} />
            <View style={styles.dividerRow}>
              <View style={styles.divider} />
              <Text style={type.small}>or with email</Text>
              <View style={styles.divider} />
            </View>
          </>
        )}

        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder="Email"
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

        <Button title="Log in" loading={busy === 'email'} disabled={busy !== null} onPress={submit} style={{ marginTop: 8 }} />
        <View style={styles.footer}>
          <Text style={type.small}>New here?</Text>
          <Pressable onPress={() => router.replace('/signup')} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.footerLink}>Create an account</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 24, gap: 14, flexGrow: 1 },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text, paddingHorizontal: 16, paddingVertical: 15, fontSize: 16 },
  passwordRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md },
  passwordInput: { flex: 1, borderWidth: 0, backgroundColor: 'transparent' },
  eye: { paddingHorizontal: 14 },
  error: { color: colors.red },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { flex: 1, height: 1, backgroundColor: colors.border },
  footer: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 'auto', paddingTop: 24 },
  footerLink: { color: colors.lime, fontSize: 13, fontFamily: fonts.bodyBold }
})
