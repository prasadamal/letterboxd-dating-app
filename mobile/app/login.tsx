import { Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { Button, FormScroll } from '../components/ui'
import { login, useAuth } from '../lib/auth'
import { googleEnabled } from '../lib/googleAuth'
import { haptic } from '../lib/haptics'
import { takeDestination } from '../lib/returnTo'
import { colors, fonts, radii, type } from '../lib/theme'
import { SLOW_HINT, useSlowHint } from '../lib/useSlowHint'

// The welcome screen's Google button signs everyone in. This page is where "Trouble signing in?" leads: the same button,
// our email address, and "Tester login" (email and password) for app-store reviewers, who can't use someone's Google
// account. Google's answer also opens it when Android closed the app meanwhile (app/+native-intent.tsx).
const SUPPORT_EMAIL = 'support@ariyoo.app'

function emailSupport() {
  Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('TwoTickets: help signing in')}`).catch(() => null)
}

export default function LoginScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  // The tester form stays hidden until "Tester login" is tapped, and nothing else opens it.
  const [testerOpen, setTesterOpen] = useState(false)

  return (
    <View style={styles.screen}>
      <FormScroll contentContainerStyle={[styles.body, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={[type.h1, { marginTop: 12 }]}>Sign in 🍿</Text>
        <Text style={type.body}>
          {googleEnabled ? 'New here or coming back, it’s the same button.' : `Sign-in isn’t available in this version of the app. Email ${SUPPORT_EMAIL} and we’ll help.`}
        </Text>
        {googleEnabled && <GoogleSignIn page="login" />}
        <Pressable onPress={emailSupport} accessibilityRole="link" hitSlop={8} style={styles.helpLink}>
          <Text style={styles.help}>Can&apos;t get in? Email {SUPPORT_EMAIL}</Text>
        </Pressable>
        {testerOpen ? (
          <TesterForm />
        ) : (
          <Pressable onPress={() => setTesterOpen(true)} accessibilityRole="button" hitSlop={8} style={styles.helpLink}>
            <Text style={styles.testerLink}>Tester login</Text>
          </Pressable>
        )}
      </FormScroll>
    </View>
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
      <View style={styles.dividerRow}>
        <View style={styles.divider} />
        <Text style={type.small}>Tester login</Text>
        <View style={styles.divider} />
      </View>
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
      <Button title="Log in" loading={busy} onPress={submit} style={{ marginTop: 8 }} />
      {slow && <Text style={type.small} accessibilityLiveRegion="polite">{SLOW_HINT}</Text>}
    </>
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
  // Room around the words, so they are easy to tap in a browser too (hitSlop only works in the phone app).
  helpLink: { alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 9 },
  help: { color: colors.muted, fontSize: 13, fontFamily: fonts.bodyBold },
  testerLink: { color: colors.faint, fontSize: 13, textDecorationLine: 'underline' }
})
