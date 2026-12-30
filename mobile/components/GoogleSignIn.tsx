import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { ApiError } from '../lib/api'
import { appleEnabled, askApple } from '../lib/appleAuth'
import { appleSignIn, googleSignIn, useAuth } from '../lib/auth'
import { GOOGLE_CLOSED_MESSAGE, getGoogleIdToken, googleEnabled, googleRedirectWaiting } from '../lib/googleAuth'
import { haptic } from '../lib/haptics'
import type { InAppBrowser } from '../lib/inAppBrowser'
import { noteNewAppleMember, noteNewMember } from '../lib/newMember'
import { currentInAppBrowser } from '../lib/ownBrowser'
import { takeDestination } from '../lib/returnTo'
import { colors, type } from '../lib/theme'
import { SLOW_HINT, useSlowHint } from '../lib/useSlowHint'
import { AppleButton } from './AppleButton'
import { ChunkyButton } from './ChunkyButton'
import { OpenInBrowser } from './OpenInBrowser'
import { Sheet } from './ui'

/**
 * The one way in, for new and returning people alike: whoever has an account is signed in, and anyone new is asked
 * their name and age once (app/signup.tsx). On the iPhone Apple's button stands above Google's, as the App Store asks
 * (guideline 4.8).
 */
export function GoogleSignIn() {
  const router = useRouter()
  const { setSession } = useAuth()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null)
  // Waiting for our own server (not for Google or Apple).
  const [sending, setSending] = useState(false)
  const slow = useSlowHint(sending)
  // React state lands a frame late: this stops a double tap from signing in twice.
  const working = useRef(false)
  // Web version opened inside another app (a link tapped in Instagram): Google signs nobody in there.
  const [otherApp, setOtherApp] = useState<InAppBrowser | null>(null)

  /** Signed in: a chat or comparison link opened while signed out (web version) opens now; otherwise Today. */
  async function enter(data: Awaited<ReturnType<typeof googleSignIn>>) {
    await setSession(data.token, data.user, data.platform, data.refreshToken)
    haptic.success()
    const destination = takeDestination()
    router.replace(destination ? (destination as never) : '/(tabs)/home')
  }

  async function withApple() {
    if (working.current) return
    working.current = true
    setError('')
    setBusy('apple')
    try {
      const signIn = await askApple()
      // Closed Apple's sheet: nothing happened, and nothing needs saying.
      if (!signIn) return
      setSending(true)
      try {
        await enter(await appleSignIn(signIn))
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'NEEDS_SIGNUP') throw err
        noteNewAppleMember(signIn)
        router.push('/signup')
      }
    } catch (err) {
      haptic.warning()
      setError(err instanceof Error ? err.message : 'Could not sign in with Apple')
    } finally {
      working.current = false
      setBusy(null)
      setSending(false)
    }
  }

  async function signIn() {
    if (working.current) return
    // Back from Google's page with its answer, the page is new and no longer knows that they chose to try it here.
    const inside = googleRedirectWaiting('login') ? null : currentInAppBrowser()
    if (inside) return setOtherApp(inside)
    working.current = true
    setError('')
    setBusy('google')
    try {
      const idToken = await getGoogleIdToken({ purpose: 'login' })
      if (!idToken) return setError(GOOGLE_CLOSED_MESSAGE)
      setSending(true)
      try {
        await enter(await googleSignIn(idToken))
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'NEEDS_SIGNUP') throw err
        noteNewMember(idToken, err.data?.name)
        router.push('/signup')
      }
    } catch (err) {
      haptic.warning()
      setError(err instanceof Error ? err.message : 'Could not sign in with Google')
    } finally {
      working.current = false
      setBusy(null)
      setSending(false)
    }
  }

  // Back from Google's page after a fresh start (web version on a phone; Android closed the app meanwhile): finish as if
  // the button had just been tapped (after this first render).
  useEffect(() => {
    if (!googleRedirectWaiting('login')) return
    const timer = setTimeout(() => signIn(), 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])

  return (
    <View style={styles.wrap}>
      {appleEnabled && <AppleButton tall onPress={withApple} busy={busy === 'apple'} disabled={busy === 'google'} />}
      {googleEnabled && <ChunkyButton title="Continue with Google" icon="logo-google" loading={busy === 'google'} disabled={busy === 'apple'} onPress={signIn} />}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {slow && <Text style={type.small} accessibilityLiveRegion="polite">{SLOW_HINT}</Text>}
      <Sheet visible={Boolean(otherApp)} onClose={() => setOtherApp(null)}>
        {otherApp && (
          <OpenInBrowser
            where={otherApp}
            onStay={() => {
              setOtherApp(null)
              signIn()
            }}
          />
        )}
      </Sheet>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  error: { color: colors.red }
})
