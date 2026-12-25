import { Ionicons } from '@expo/vector-icons'
import Constants from 'expo-constants'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, KeyboardRoom, ProgressBar, useKeyboardOpen } from '../components/ui'
import { TopFourPicker } from '../components/TopFourPicker'
import { appleEnabled, askApple, stillGood, takeForSignup } from '../lib/appleAuth'
import { ApiError } from '../lib/api'
import { appleSignIn, googleSignIn, useAuth } from '../lib/auth'
import { GOOGLE_CLOSED_MESSAGE, getGoogleIdToken, googleEnabled, googleRedirectDraft, googleRedirectWaiting } from '../lib/googleAuth'
import { AppleButton } from '../components/AppleButton'
import { OpenInBrowser } from '../components/OpenInBrowser'
import { haptic } from '../lib/haptics'
import { currentInAppBrowser } from '../lib/ownBrowser'
import { takeDestination } from '../lib/returnTo'
import { markTopFourPending, clearTopFourPending } from '../lib/topFourPending'
import { EMPTY_TOP_FOUR, type TopFour } from '../lib/topFour'
import { ageProblem } from '../lib/signupAge'
import { colors, fonts, radii, type } from '../lib/theme'
import { SLOW_HINT, useSlowHint } from '../lib/useSlowHint'

type Step = 'name' | 'account' | 'picks'
const STEPS: Step[] = ['name', 'account', 'picks']

type Form = { name: string; age: string; friendCode: string; terms: boolean }
const EMPTY_FORM: Form = { name: '', age: '', friendCode: '', terms: false }

// Web version on a phone: the answers this wizard noted before going to Google's page, read back with their types.
function formFromDraft(draft: Record<string, unknown>): Form {
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '')
  return { name: text(draft.name), age: text(draft.age).replace(/[^0-9]/g, '').slice(0, 3), friendCode: text(draft.friendCode), terms: draft.terms === true }
}

// Three screens, nothing else: your name and age, Continue with Google (or Apple, on the iPhone), and your top four
// (two films you love, two you can't stand). TwoTickets is 18+, so age is asked up front (lib/signupAge.ts). No country or
// dating questions: it's for any film fan anywhere, and dates are turned on later in Settings.
// The account is created at "account"; "picks" comes after, signed in, and can't be skipped (an app
// closed mid-way comes back to it, see app/index.tsx).
export default function SignupScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const typing = useKeyboardOpen()
  const { setSession, refreshUser } = useAuth()
  // Back from Google's page after a fresh start (web version on a phone), signed in there or not: the same answers, on the Google step.
  const [resumed] = useState(() => {
    const draft = googleRedirectDraft('signup')
    return draft ? formFromDraft(draft) : null
  })
  const [index, setIndex] = useState(() => (resumed ? STEPS.indexOf('account') : 0))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null)
  // Waiting for our own server (not for Google or Apple).
  const [sending, setSending] = useState(false)
  const slow = useSlowHint(sending)
  const [created, setCreated] = useState(false)
  const [picks, setPicks] = useState<TopFour>(EMPTY_TOP_FOUR)
  const [showCode, setShowCode] = useState(Boolean(resumed?.friendCode))
  // Stops a double tap from opening Google's chooser or Apple's sheet (and creating the account) twice.
  const creating = useRef(false)
  const ageInput = useRef<TextInput>(null)
  // From "Continue with Apple" on the log-in screen: Apple has answered already, with the name.
  const [fromLogin] = useState(takeForSignup)
  const apple = useRef(fromLogin)
  const [form, setForm] = useState<Form>(() => resumed ?? { ...EMPTY_FORM, name: fromLogin?.name ?? '' })
  // Web version opened inside another app (a link tapped in Instagram): Google signs nobody in there, so that comes
  // before the questions.
  const [inApp, setInApp] = useState(currentInAppBrowser)

  const step = STEPS[index]
  const otherApp = googleEnabled && step === 'name' ? inApp : null
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }))

  function validate(): string {
    switch (step) {
      case 'name':
        if (form.name.trim().length < 2) return 'Tell us what to call you.'
        return ageProblem(form.age)
      case 'account':
        if (!googleEnabled) return 'Sign-up isn’t open in this test version yet.'
        return form.terms ? '' : 'Please accept the Terms and Privacy Policy.'
      default:
        return ''
    }
  }

  async function createAccount(way: 'google' | 'apple' = 'google') {
    if (creating.current) return
    creating.current = true
    setBusy(way)
    try {
      const answers = {
        name: form.name.trim(),
        age: Number(form.age),
        datingEnabled: false,
        termsAccepted: true,
        ...(form.friendCode.trim() ? { referralCode: form.friendCode.trim().toUpperCase() } : {})
      }
      const data = await (way === 'apple' ? withApple(answers) : withGoogle(answers))
      if (!data) return
      await setSession(data.token, data.user, data.platform, data.refreshToken)
      setCreated(true)
      haptic.success()
      // An account already existed for this Google account: it's signed in, and sign-up is done.
      if (!data.isNew) {
        const destination = takeDestination()
        return destination ? router.replace(destination as never) : router.replace('/(tabs)/home')
      }
      // If the app closes before the four are saved, it comes back to them.
      await markTopFourPending(data.user.id).catch(() => null)
      setIndex(STEPS.indexOf('picks'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account')
    } finally {
      creating.current = false
      setBusy(null)
      setSending(false)
    }
  }

  // The wizard's answers stay on screen if anything fails, so trying again needs no retyping.
  async function withGoogle(answers: Record<string, unknown>) {
    // On a phone the web version leaves for Google's page: the answers go with it and come back filled in.
    const idToken = await getGoogleIdToken({ purpose: 'signup', draft: form })
    if (!idToken) {
      setError(GOOGLE_CLOSED_MESSAGE)
      return null
    }
    setSending(true)
    return googleSignIn(idToken, answers)
  }

  async function withApple(answers: Record<string, unknown>) {
    // One sheet is enough: for someone who came from the log-in screen, and for a second try when our server was away.
    if (!stillGood(apple.current)) apple.current = await askApple()
    if (!apple.current) return null
    setSending(true)
    try {
      return await appleSignIn(apple.current, answers)
    } catch (err) {
      if (err instanceof ApiError && err.code === 'APPLE_TOKEN_INVALID') apple.current = null
      throw err
    }
  }

  // Back from Google's page after a fresh start (web version on a phone): create the account with the answers (after this first render).
  useEffect(() => {
    if (!resumed || !googleRedirectWaiting('signup')) return
    const timer = setTimeout(() => createAccount(), 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])

  async function next(way?: 'google' | 'apple') {
    const problem = validate()
    setError(problem)
    if (problem) {
      haptic.warning()
      return
    }
    if (step === 'account') return createAccount(way)
    setIndex((i) => Math.min(i + 1, STEPS.length - 1))
  }

  async function finished() {
    await clearTopFourPending().catch(() => null)
    await refreshUser().catch(() => null)
    const destination = takeDestination()
    return destination ? router.replace(destination as never) : router.replace('/(tabs)/home')
  }

  function back() {
    setError('')
    // Opened straight from a link (web version) there's nothing to go back to: go to the welcome screen.
    if (index === 0) return router.canGoBack() ? router.back() : router.replace('/welcome')
    setIndex((i) => i - 1)
  }

  // Android's Back button steps back through the questions like the on-screen arrow, instead of closing
  // the wizard and losing the answers. Once the account exists, Back stays on the top four: they finish it.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (busy) return true
        if (step === 'picks' || created) return true
        if (index === 0) return false
        setError('')
        setIndex((i) => i - 1)
        return true
      })
      return () => sub.remove()
    }, [busy, step, created, index])
  )

  const progress = ((index + 1) / STEPS.length) * 100

  return (
    <KeyboardRoom style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        {!created ? (
          <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
        ) : (
          <View style={styles.backBtn} />
        )}
        <View style={{ flex: 1 }}>
          <ProgressBar value={progress} label="Sign-up" height={6} />
        </View>
      </View>

      {step === 'picks' ? (
        // The top four fills the screen and never scrolls as a page; only its list of films scrolls.
        <View style={[styles.picks, { paddingBottom: insets.bottom + 16 }]}>
          <TopFourPicker picks={picks} onChange={setPicks} onSaved={finished} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" bounces={false}>
          {otherApp && (
            <>
              <Text style={type.h1}>Join TwoTickets</Text>
              <OpenInBrowser where={otherApp} page="signup" onStay={() => setInApp(null)} />
            </>
          )}

          {step === 'name' && !otherApp && (
            <>
              <Text style={type.h1}>What should we call you?</Text>
              <TextInput style={styles.bigInput} maxFontSizeMultiplier={1.15} value={form.name} onChangeText={(name) => set({ name })} placeholder="Your first name" placeholderTextColor={colors.faint} autoFocus autoCapitalize="words" returnKeyType="next" onSubmitEditing={() => ageInput.current?.focus()} maxLength={80} accessibilityLabel="Your first name" />
              <Text style={type.small}>This is how you&apos;ll appear on your taste profile.</Text>
              {/* The same line as the name above it, so the two boxes start and end together on every phone. */}
              <View style={styles.ageBlock}>
                <Text style={styles.ageLabel}>Your age</Text>
                <TextInput ref={ageInput} style={styles.bigInput} maxFontSizeMultiplier={1.15} value={form.age} onChangeText={(v) => set({ age: v.replace(/[^0-9]/g, '').slice(0, 3) })} placeholder="18+" placeholderTextColor={colors.faint} keyboardType="number-pad" returnKeyType="next" onSubmitEditing={() => next()} maxLength={3} accessibilityLabel="Your age" />
              </View>
              <Text style={type.small}>TwoTickets is for people 18 and over. Other members can see your age on your profile.</Text>
            </>
          )}

          {step === 'account' && (
            <>
              <Text style={type.h1}>Hi {form.name.trim().split(' ')[0]}, save your taste</Text>
              <Text style={type.body}>
                {googleEnabled
                  ? `Sign up with your ${appleEnabled ? 'Apple or Google' : 'Google'} account. No new password to remember.`
                  : 'Sign-up isn’t open in this test version yet. Already have an account? Log in instead.'}
              </Text>
              <Pressable style={styles.termsRow} onPress={() => set({ terms: !form.terms })} accessibilityRole="checkbox" aria-checked={form.terms}>
                <View style={[styles.checkbox, form.terms && styles.checkboxOn]}>{form.terms && <Ionicons name="checkmark" size={14} color={colors.onLime} />}</View>
                <Text style={styles.termsText}>
                  I&apos;m 18+ and accept the{' '}
                  <Text style={styles.link} onPress={() => Linking.openURL(String(Constants.expoConfig?.extra?.termsUrl))}>Terms</Text> (zero tolerance for abuse) and the{' '}
                  <Text style={styles.link} onPress={() => Linking.openURL(String(Constants.expoConfig?.extra?.privacyPolicyUrl))}>Privacy Policy</Text>.
                </Text>
              </Pressable>
              {showCode ? (
                <TextInput style={styles.input} value={form.friendCode} onChangeText={(friendCode) => set({ friendCode })} placeholder="Friend's code" placeholderTextColor={colors.faint} autoCapitalize="characters" autoCorrect={false} autoFocus />
              ) : (
                <Pressable onPress={() => setShowCode(true)} accessibilityRole="button" hitSlop={8}>
                  <Text style={styles.codeLink}>Have a friend&apos;s code?</Text>
                </Pressable>
              )}
            </>
          )}

          {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
          {slow && <Text style={type.small} accessibilityLiveRegion="polite">{SLOW_HINT}</Text>}
        </ScrollView>
      )}

      {step !== 'picks' && (
        <View style={[styles.footer, { paddingBottom: (typing ? 0 : insets.bottom) + 16 }]}>
          {step === 'account' && appleEnabled && <AppleButton busy={busy === 'apple'} disabled={busy !== null || !googleEnabled} onPress={() => next('apple')} />}
          {!otherApp && <Button title={step === 'account' ? 'Continue with Google' : 'Continue'} icon={step === 'account' ? 'logo-google' : 'arrow-forward'} loading={busy === 'google'} disabled={busy !== null || (step === 'account' && !googleEnabled)} onPress={() => next('google')} style={appleEnabled && step === 'account' && { marginTop: 8 }} />}
          {step === 'account' && !googleEnabled && <Button title="Log in" variant="ghost" onPress={() => router.replace('/login')} />}
          {index === 0 && <Button title="I already have an account" variant="ghost" onPress={() => router.replace('/login')} />}
        </View>
      )}
    </KeyboardRoom>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  backBtn: { width: 32 },
  body: { padding: 24, gap: 16, flexGrow: 1 },
  picks: { flex: 1, paddingHorizontal: 24, paddingTop: 16 },
  bigInput: { fontFamily: fonts.display, fontSize: 30, color: colors.text, borderBottomWidth: 2, borderBottomColor: colors.lime, paddingVertical: 10 },
  ageBlock: { marginTop: 8 },
  ageLabel: { fontFamily: fonts.bodySemi, fontSize: 16, color: colors.text },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text, paddingHorizontal: 16, paddingVertical: 15, fontSize: 16 },
  termsRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxOn: { backgroundColor: colors.lime, borderColor: colors.lime },
  termsText: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 19 },
  link: { color: colors.text, textDecorationLine: 'underline' },
  codeLink: { color: colors.muted, fontSize: 14, textDecorationLine: 'underline' },
  error: { color: colors.red, fontSize: 14 },
  footer: { paddingHorizontal: 24, gap: 4 }
})
