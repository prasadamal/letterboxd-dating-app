import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { ApiError } from '../lib/api'
import { googleSignIn, useAuth } from '../lib/auth'
import { GOOGLE_CLOSED_MESSAGE, getGoogleIdToken, googleRedirectWaiting } from '../lib/googleAuth'
import { haptic } from '../lib/haptics'
import { noteNewMember } from '../lib/newMember'
import { currentInAppBrowser } from '../lib/ownBrowser'
import { takeDestination } from '../lib/returnTo'
import { colors, type } from '../lib/theme'
import { SLOW_HINT, useSlowHint } from '../lib/useSlowHint'
import { ChunkyButton } from './ChunkyButton'
import { OpenInBrowser } from './OpenInBrowser'

/**
 * The one way in, for new and returning people alike: whoever has an account is signed in, and anyone new is asked
 * their name and age once (app/signup.tsx). On the welcome screen and on the sign-in page (app/login.tsx).
 */
export function GoogleSignIn({ page }: { page: 'welcome' | 'login' }) {
  const router = useRouter()
  const { setSession } = useAuth()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Waiting for our own server (not for Google).
  const [sending, setSending] = useState(false)
  const slow = useSlowHint(sending)
  // React state lands a frame late: this stops a double tap from signing in twice.
  const working = useRef(false)
  // Web version opened inside another app (a link tapped in Instagram): Google signs nobody in there.
  const [otherApp, setOtherApp] = useState(currentInAppBrowser)

  async function signIn() {
    if (working.current) return
    // The way out of that other app needs more room than the welcome screen has.
    if (page === 'welcome' && currentInAppBrowser()) return router.push('/login')
    working.current = true
    setError('')
    setBusy(true)
    try {
      const idToken = await getGoogleIdToken({ purpose: 'login' })
      if (!idToken) return setError(GOOGLE_CLOSED_MESSAGE)
      setSending(true)
      try {
        const data = await googleSignIn(idToken)
        await setSession(data.token, data.user, data.platform, data.refreshToken)
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'NEEDS_SIGNUP') throw err
        noteNewMember(idToken, err.data?.name)
        return router.push('/signup')
      }
      haptic.success()
      // A chat or comparison link opened while signed out (web version) opens now; otherwise Today.
      const destination = takeDestination()
      router.replace(destination ? (destination as never) : '/(tabs)/home')
    } catch (err) {
      haptic.warning()
      setError(err instanceof Error ? err.message : 'Could not sign in with Google')
    } finally {
      working.current = false
      setBusy(false)
      setSending(false)
    }
  }

  // Back from Google's page after a fresh start (web version on a phone; Android closed the app meanwhile): finish as if
  // the button had just been tapped (after this first render).
  useEffect(() => {
    if (!googleRedirectWaiting('login')) return
    const timer = setTimeout(() => {
      // Still there? The same button on the screen underneath may have taken it.
      if (googleRedirectWaiting('login')) signIn()
    }, 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])

  if (page === 'login' && otherApp) return <OpenInBrowser where={otherApp} onStay={() => setOtherApp(null)} />
  return (
    <View style={styles.wrap}>
      <ChunkyButton title="Continue with Google" icon="logo-google" loading={busy} onPress={signIn} />
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {slow && <Text style={type.small} accessibilityLiveRegion="polite">{SLOW_HINT}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  error: { color: colors.red }
})
