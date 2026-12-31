import Ionicons from '@expo/vector-icons/Ionicons'
import Constants from 'expo-constants'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BackHandler, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AppleButton } from '../components/AppleButton'
import { Button, KeyboardRoom, ProgressBar, RoomScroll, useKeyboardOpen } from '../components/ui'
import { TopFourPicker } from '../components/TopFourPicker'
import { ApiError } from '../lib/api'
import { askApple, stillGood } from '../lib/appleAuth'
import { appleSignIn, googleSignIn, useAuth } from '../lib/auth'
import { friendCodeFrom } from '../lib/friendCode'
import { GOOGLE_CLOSED_MESSAGE, getGoogleIdToken, googleRedirectDraft, googleRedirectWaiting } from '../lib/googleAuth'
import { haptic } from '../lib/haptics'
import { forgetNewMember, newMember } from '../lib/newMember'
import { takeDestination } from '../lib/returnTo'
import { clearTopFourPending, keepPicks, markTopFourPending } from '../lib/topFourPending'
import { EMPTY_TOP_FOUR, type TopFour } from '../lib/topFour'
import { ageProblem } from '../lib/signupAge'
import { colors, fonts, radii, type } from '../lib/theme'
import { SLOW_HINT, useSlowHint } from '../lib/useSlowHint'

type Form = { name: string; age: string; friendCode: string; terms: boolean }

// Web version on a phone: the answers this screen noted before going to Google's page, read back with their types.
function formFromDraft(draft: Record<string, unknown>): Form {
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '')
  return { name: text(draft.name), age: text(draft.age).replace(/[^0-9]/g, '').slice(0, 3), friendCode: text(draft.friendCode), terms: draft.terms === true }
}

// New here: Google or Apple has already said who they are (components/GoogleSignIn.tsx), so this asks the rest on one screen:
// name, age and the Terms. Then their top four (two films they love, two they can't stand). TwoTickets is 18+, so age is
// asked here (lib/signupAge.ts). No country or dating questions: it's for any film fan anywhere, and dates are turned on
// later in Settings. The account is made with Continue; the top four come after, signed in, and can't be skipped (an app
// closed mid-way comes back to them, see app/index.tsx).
export default function SignupScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const typing = useKeyboardOpen()
  const { user, setSession, refreshUser } = useAuth()
  // Back from Google's page after a fresh start (web version on a phone), signed in there or not: the same answers.
  const [resumed] = useState(() => {
    const draft = googleRedirectDraft('signup')
    return draft ? formFromDraft(draft) : null
  })
  // Google's answer for them, from the button that led here. Null once it has run out: this screen then asks Google itself.
  const [arrived] = useState(newMember)
  const [idToken, setIdToken] = useState(arrived?.via === 'google' ? arrived.idToken : null)
  // The same from Apple, on the iPhone.
  const viaApple = arrived?.via === 'apple'
  const [apple, setApple] = useState(arrived?.via === 'apple' ? arrived.signIn : null)
  // Opened from a link or reloaded, nobody has signed in with Google or Apple yet.
  const [lost] = useState(!arrived && !resumed)
  const [step, setStep] = useState<'about' | 'picks'>('about')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Waiting for our own server (not for Google or Apple).
  const [sending, setSending] = useState(false)
  const slow = useSlowHint(sending)
  const [picks, setPicks] = useState<TopFour>(EMPTY_TOP_FOUR)
  const [showCode, setShowCode] = useState(Boolean(resumed?.friendCode))
  // Stops a double tap from creating the account twice.
  const creating = useRef(false)
  const ageInput = useRef<TextInput>(null)
  const [form, setForm] = useState<Form>(() => resumed ?? { name: arrived?.firstName ?? '', age: '', friendCode: '', terms: false })
  // With no name from Google or Apple, the keyboard opens for it.
  const [askName] = useState(!form.name)

  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }))

  function problem(): string {
    if (form.name.trim().length < 2) return 'Tell us what to call you.'
    return ageProblem(form.age) || (form.terms ? '' : 'Please accept the Terms and Privacy Policy.')
  }

  async function createAccount() {
    if (creating.current) return
    const missing = problem()
    setError(missing)
    if (missing) return haptic.warning()
    creating.current = true
    setBusy(true)
    try {
      const answers = {
        name: form.name.trim(),
        age: Number(form.age),
        datingEnabled: false,
        termsAccepted: true,
        ...(form.friendCode.trim() ? { referralCode: form.friendCode.trim().toUpperCase() } : {})
      }
      // Their answer is kept for another try, like the ones typed here: if our server fails, nobody has to choose their
      // account again.
      let data: Awaited<ReturnType<typeof googleSignIn>>
      if (viaApple) {
        const signIn = stillGood(apple) ? apple : await askApple()
        if (!signIn) return
        setApple(signIn)
        setSending(true)
        data = await appleSignIn(signIn, answers)
      } else {
        // On a phone the web version leaves for Google's page: the answers go with it and come back filled in.
        const token = idToken ?? (await getGoogleIdToken({ purpose: 'signup', draft: form }))
        if (!token) return setError(GOOGLE_CLOSED_MESSAGE)
        setIdToken(token)
        setSending(true)
        data = await googleSignIn(token, answers)
      }
      await setSession(data.token, data.user, data.platform, data.refreshToken)
      forgetNewMember()
      haptic.success()
      // An account already existed for this Google or Apple account: it's signed in, and sign-up is done.
      if (!data.isNew) {
        const destination = takeDestination()
        return destination ? router.replace(destination as never) : router.replace('/(tabs)/home')
      }
      // If the app closes before the four are saved, it comes back to them.
      await markTopFourPending(data.user.id).catch(() => null)
      setStep('picks')
    } catch (err) {
      haptic.warning()
      if (err instanceof ApiError && err.code === 'GOOGLE_TOKEN_INVALID') {
        // Google's answer is good for an hour. The next tap opens Google again (not this one: a browser only lets a tap do that).
        setIdToken(null)
        return setError('That took a while, so Google needs to confirm it’s you once more.')
      }
      if (err instanceof ApiError && err.code === 'APPLE_TOKEN_INVALID') {
        setApple(null)
        return setError('That took a while, so Apple needs to confirm it’s you once more.')
      }
      setError(err instanceof Error ? err.message : 'Could not create your account')
    } finally {
      creating.current = false
      setBusy(false)
      setSending(false)
    }
  }

  // Back from Google's page after a fresh start (web version on a phone): create the account with the answers (after this first render).
  useEffect(() => {
    if (!resumed || !googleRedirectWaiting('signup')) return
    const timer = setTimeout(() => createAccount(), 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])

  // Kept on the phone as they are picked: an app closed before "Save my four" comes back with them (app/pick-four.tsx).
  function pick(next: TopFour) {
    setPicks(next)
    if (user) keepPicks(user.id, next).catch(() => null)
  }

  async function finished() {
    await clearTopFourPending().catch(() => null)
    await refreshUser().catch(() => null)
    const destination = takeDestination()
    return destination ? router.replace(destination as never) : router.replace('/(tabs)/home')
  }

  // Once the account exists, Android's Back stays on the top four: they finish sign-up.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => busy || step === 'picks')
      return () => sub.remove()
    }, [busy, step])
  )

  if (lost) return <Redirect href="/" />

  return (
    <KeyboardRoom style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        {step === 'about' ? (
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
        ) : (
          <View style={styles.backBtn} />
        )}
        <View style={{ flex: 1 }}>
          <ProgressBar value={step === 'about' ? 50 : 100} label="Sign-up" height={6} />
        </View>
      </View>

      {step === 'picks' ? (
        // The top four fills the screen and never scrolls as a page; only its list of films scrolls.
        <View style={[styles.picks, { paddingBottom: insets.bottom + 16 }]}>
          <TopFourPicker picks={picks} onChange={pick} onSaved={finished} />
        </View>
      ) : (
        <>
          <RoomScroll contentContainerStyle={styles.body} bounces={false}>
            <Text style={type.h1}>What should we call you?</Text>
            <TextInput style={styles.bigInput} maxFontSizeMultiplier={1.15} value={form.name} onChangeText={(name) => set({ name })} placeholder="Your first name" placeholderTextColor={colors.faint} autoFocus={askName} autoCapitalize="words" returnKeyType="next" onSubmitEditing={() => ageInput.current?.focus()} maxLength={80} accessibilityLabel="Your first name" />
            {/* The same line as the name above it, so the two boxes start and end together on every phone. */}
            <View style={styles.ageBlock}>
              <Text style={styles.ageLabel}>Your age</Text>
              <TextInput ref={ageInput} style={styles.bigInput} maxFontSizeMultiplier={1.15} value={form.age} onChangeText={(v) => set({ age: v.replace(/[^0-9]/g, '').slice(0, 3) })} placeholder="18+" placeholderTextColor={colors.faint} keyboardType="number-pad" returnKeyType="done" maxLength={3} accessibilityLabel="Your age" />
            </View>
            <Text style={type.small}>TwoTickets is for people 18 and over. Other members can see your name and age on your profile.</Text>
            <Pressable style={styles.termsRow} onPress={() => set({ terms: !form.terms })} accessibilityRole="checkbox" aria-checked={form.terms}>
              <View style={[styles.checkbox, form.terms && styles.checkboxOn]}>{form.terms && <Ionicons name="checkmark" size={14} color={colors.onLime} />}</View>
              <Text style={styles.termsText}>
                I&apos;m 18+ and accept the{' '}
                <Text style={styles.link} onPress={() => Linking.openURL(String(Constants.expoConfig?.extra?.termsUrl))}>Terms</Text> (zero tolerance for abuse) and the{' '}
                <Text style={styles.link} onPress={() => Linking.openURL(String(Constants.expoConfig?.extra?.privacyPolicyUrl))}>Privacy Policy</Text>.
              </Text>
            </Pressable>
            {showCode ? (
              <TextInput style={styles.input} value={form.friendCode} onChangeText={(text) => set({ friendCode: friendCodeFrom(text) })} placeholder="Friend's code" placeholderTextColor={colors.faint} autoCapitalize="characters" autoCorrect={false} autoFocus={!resumed} />
            ) : (
              <Pressable onPress={() => setShowCode(true)} accessibilityRole="button" hitSlop={8} style={styles.codeButton}>
                <Text style={styles.codeLink}>Have a friend&apos;s code?</Text>
              </Pressable>
            )}
          </RoomScroll>
          <View style={[styles.footer, { paddingBottom: (typing ? 0 : insets.bottom) + 16 }]}>
            {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
            {slow && <Text style={type.small} accessibilityLiveRegion="polite">{SLOW_HINT}</Text>}
            {viaApple && !apple ? (
              <AppleButton busy={busy} onPress={createAccount} />
            ) : (
              <Button title={idToken || apple ? 'Continue' : 'Continue with Google'} icon={idToken || apple ? 'arrow-forward' : 'logo-google'} loading={busy} onPress={createAccount} />
            )}
          </View>
        </>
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
  codeButton: { alignSelf: 'flex-start', paddingVertical: 4 },
  codeLink: { color: colors.muted, fontSize: 14, textDecorationLine: 'underline' },
  error: { color: colors.red, fontSize: 14 },
  footer: { paddingHorizontal: 24, paddingTop: 8, gap: 8 }
})
