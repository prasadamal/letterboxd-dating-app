import { Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, FormScroll } from '../components/ui'
import { ApiError } from '../lib/api'
import { appleEnabled, askApple, keepForSignup } from '../lib/appleAuth'
import { appleSignIn, googleSignIn, login, useAuth } from '../lib/auth'
import { GOOGLE_CLOSED_MESSAGE, getGoogleIdToken, googleEnabled, googleRedirectWaiting } from '../lib/googleAuth'
import { AppleButton } from '../components/AppleButton'
import { OpenInBrowser } from '../components/OpenInBrowser'
import { haptic } from '../lib/haptics'
import { currentInAppBrowser } from '../lib/ownBrowser'
import { takeDestination } from '../lib/returnTo'
import { colors, fonts, radii, type } from '../lib/theme'
import { SLOW_HINT, useSlowHint } from '../lib/useSlowHint'

// Everyone signs in with Google, or on the iPhone with Apple. Email and password log-in is only for testers and
// app-store reviewers (who can't use someone's Google account), behind a small "Tester login" link on the phone and the web.
// There's no email sign-up and no password reset, so anyone who can't log in is pointed to support by email.
const SUPPORT_EMAIL = 'support@ariyoo.app'

function emailSupport() {
  Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('TwoTickets: help logging in')}`).catch(() => null)
}
export default function LoginScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { setSession } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  // After a failed email log-in, help is offered more plainly.
  const [failedEmail, setFailedEmail] = useState(false)
  const [busy, setBusy] = useState<'email' | 'google' | 'apple' | null>(null)
  // Waiting for our own server (not for Google or Apple).
  const [sending, setSending] = useState(false)
  const slow = useSlowHint(sending)
  // React state lands a frame late: this stops a double tap from signing in twice.
  const working = useRef(false)
  // The tester form stays hidden until "Tester login" is tapped.
  const [testerOpen, setTesterOpen] = useState(false)
  const emailLoginShown = testerOpen
  // Web version opened inside another app (a link tapped in Instagram): Google signs nobody in there.
  const [otherApp, setOtherApp] = useState(currentInAppBrowser)

  async function finish(data: Awaited<ReturnType<typeof login>>) {
    await setSession(data.token, data.user, data.platform, data.refreshToken)
    haptic.success()
    // A chat or comparison link opened while signed out (web version) opens now; otherwise Today.
    const destination = takeDestination()
    if (destination) router.replace(destination as never)
    else router.replace('/(tabs)/home')
  }

  async function submit() {
    if (working.current) return
    working.current = true
    setError('')
    setBusy('email')
    setSending(true)
    try {
      await finish(await login(email.trim(), password))
    } catch (err) {
      haptic.warning()
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setFailedEmail(true)
    } finally {
      working.current = false
      setBusy(null)
      setSending(false)
    }
  }

  async function withGoogle() {
    if (working.current) return
    working.current = true
    setError('')
    setBusy('google')
    try {
      const idToken = await getGoogleIdToken({ purpose: 'login' })
      if (!idToken) return setError(GOOGLE_CLOSED_MESSAGE)
      setSending(true)
      await finish(await googleSignIn(idToken))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NEEDS_SIGNUP') {
        // New to TwoTickets: a few questions first, then Google again to create the account.
        router.replace({ pathname: '/signup', params: { via: 'google' } })
        return
      }
      notSignedIn(err, 'Could not sign in with Google')
    } finally {
      working.current = false
      setBusy(null)
      setSending(false)
    }
  }

  async function withApple() {
    if (working.current) return
    working.current = true
    setError('')
    setBusy('apple')
    try {
      const signIn = await askApple()
      if (!signIn) return
      setSending(true)
      try {
        await finish(await appleSignIn(signIn))
      } catch (err) {
        if (!(err instanceof ApiError && err.code === 'NEEDS_SIGNUP')) throw err
        // New to TwoTickets: the questions come first, and Apple's answer waits for them.
        keepForSignup(signIn)
        router.replace({ pathname: '/signup', params: { via: 'apple' } })
      }
    } catch (err) {
      notSignedIn(err, 'Could not sign in with Apple')
    } finally {
      working.current = false
      setBusy(null)
      setSending(false)
    }
  }

  function notSignedIn(err: unknown, otherwise: string) {
    haptic.warning()
    // A password account (a tester's): its log-in form opens.
    if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') setTesterOpen(true)
    setError(err instanceof Error ? err.message : otherwise)
  }

  // Web version on a phone: back from Google's page, finish signing in as if the button had just been tapped
  // (after this first render).
  useEffect(() => {
    if (!googleRedirectWaiting('login')) return
    const timer = setTimeout(() => withGoogle(), 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])

  return (
    <View style={styles.screen}>
      <FormScroll contentContainerStyle={[styles.body, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={[type.h1, { marginTop: 12 }]}>Welcome back 🍿</Text>
        <Text style={type.body}>Today&apos;s films are waiting.</Text>

        {googleEnabled && (
          <>
            {appleEnabled && (
              <View style={{ marginTop: 8 }}>
                <AppleButton onPress={withApple} busy={busy === 'apple'} disabled={busy !== null} />
              </View>
            )}
            {otherApp ? (
              <OpenInBrowser where={otherApp} page="login" onStay={() => setOtherApp(null)} />
            ) : (
              <Button title="Continue with Google" icon="logo-google" loading={busy === 'google'} disabled={busy !== null} onPress={withGoogle} style={{ marginTop: appleEnabled ? 0 : 8 }} />
            )}
            {emailLoginShown && (
              <View style={styles.dividerRow}>
                <View style={styles.divider} />
                <Text style={type.small}>Tester login</Text>
                <View style={styles.divider} />
              </View>
            )}
          </>
        )}
        {!emailLoginShown && !googleEnabled && (
          <Text style={type.body}>Sign-in isn&apos;t available in this version of the app. Email {SUPPORT_EMAIL} and we&apos;ll help.</Text>
        )}

        {emailLoginShown && (
          <>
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
          </>
        )}
        {!emailLoginShown && !!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
        {slow && <Text style={type.small} accessibilityLiveRegion="polite">{SLOW_HINT}</Text>}
        {!emailLoginShown ? (
          failedEmail ? (
            <View style={styles.help}>
              <Text style={type.small}>Can&apos;t get in? Email us and we&apos;ll help you back into your account.</Text>
              <Button title={`Email ${SUPPORT_EMAIL}`} icon="mail-outline" variant="secondary" size="md" onPress={emailSupport} />
            </View>
          ) : (
            <Pressable onPress={emailSupport} accessibilityRole="link" hitSlop={8} style={styles.helpLink}>
              <Text style={styles.footerLink}>Can&apos;t get in? Email {SUPPORT_EMAIL}</Text>
            </Pressable>
          )
        ) : failedEmail ? (
          <View style={styles.help}>
            <Text style={type.small}>Forgot your password or can&apos;t get in? Email us and we&apos;ll help you back into your account.</Text>
            <Button title={`Email ${SUPPORT_EMAIL}`} icon="mail-outline" variant="secondary" size="md" onPress={emailSupport} />
          </View>
        ) : (
          <Pressable onPress={emailSupport} accessibilityRole="link" hitSlop={8} style={styles.helpLink}>
            <Text style={styles.footerLink}>Forgot your password? Email {SUPPORT_EMAIL}</Text>
          </Pressable>
        )}
        {!testerOpen && (
          <Pressable onPress={() => setTesterOpen(true)} accessibilityRole="button" hitSlop={8} style={styles.helpLink}>
            <Text style={styles.testerLink}>Tester login</Text>
          </Pressable>
        )}
        <View style={styles.footer}>
          <Text style={type.small}>New here?</Text>
          <Pressable onPress={() => router.replace('/signup')} accessibilityRole="button" style={styles.footerButton}>
            <Text style={styles.footerLink}>Create an account</Text>
          </Pressable>
        </View>
      </FormScroll>
    </View>
  )
}

const styles = StyleSheet.create({
  testerLink: { color: colors.faint, fontSize: 13, textDecorationLine: 'underline' },
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 24, gap: 14, flexGrow: 1 },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text, paddingHorizontal: 16, paddingVertical: 15, fontSize: 16 },
  passwordRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md },
  passwordInput: { flex: 1, borderWidth: 0, backgroundColor: 'transparent' },
  eye: { paddingHorizontal: 14 },
  error: { color: colors.red },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { flex: 1, height: 1, backgroundColor: colors.border },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 'auto', paddingTop: 12 },
  // Room around the words, so they are easy to tap in a browser too (hitSlop only works in the phone app).
  footerButton: { paddingHorizontal: 8, paddingVertical: 13 },
  footerLink: { color: colors.lime, fontSize: 13, fontFamily: fonts.bodyBold },
  helpLink: { alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 9 },
  help: { gap: 10, padding: 14, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }
})
