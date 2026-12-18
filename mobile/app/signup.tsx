import { Ionicons } from '@expo/vector-icons'
import * as ImagePicker from 'expo-image-picker'
import Constants from 'expo-constants'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BackHandler, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Avatar, Button, Chip, ProgressBar } from '../components/ui'
import { apiFetch } from '../lib/api'
import { googleSignIn, useAuth } from '../lib/auth'
import { getGoogleIdToken, googleEnabled, googleRedirectDraft, googleRedirectWaiting } from '../lib/googleAuth'
import { haptic } from '../lib/haptics'
import { GENDER_OPTIONS, toggleInList } from '../lib/profileOptions'
import { takeDestination } from '../lib/returnTo'
import { colors, fonts, radii, type } from '../lib/theme'
import type { Gender } from '../lib/types'
import { inPeopleArea, PEOPLE_COUNTRIES } from '../lib/peopleArea'

type Step = 'name' | 'age' | 'country' | 'here' | 'identity' | 'account' | 'photo'
const QUICK_COUNTRIES = ['India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany']

const EMPTY_FORM = {
  name: '',
  age: '',
  country: '',
  dating: null as boolean | null,
  gender: null as Gender | null,
  interestedIn: [] as Gender[],
  friendCode: '',
  terms: false
}
type Form = typeof EMPTY_FORM

function stepsFor(dating: boolean | null): Step[] {
  return ['name', 'age', 'country', 'here', ...(dating ? (['identity'] as Step[]) : []), 'account', 'photo']
}

// Home Screen web app: the answers this wizard noted before going to Google's page, read back with their types.
function formFromDraft(draft: Record<string, unknown>): Form {
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '')
  return {
    name: text(draft.name),
    age: text(draft.age),
    country: text(draft.country),
    dating: typeof draft.dating === 'boolean' ? draft.dating : null,
    gender: typeof draft.gender === 'string' ? (draft.gender as Gender) : null,
    interestedIn: Array.isArray(draft.interestedIn) ? (draft.interestedIn.filter((g) => typeof g === 'string') as Gender[]) : [],
    friendCode: text(draft.friendCode),
    terms: draft.terms === true
  }
}

// One question per screen. The account is created at "account" with Google (email sign-up is off in
// testing builds); "photo" comes after, signed in.
export default function SignupScreen() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { setSession, refreshUser } = useAuth()
  // Back from Google's page in the Home Screen web app: the same answers, on the last question.
  const [resumed] = useState(() => {
    const draft = googleRedirectWaiting('signup') ? googleRedirectDraft('signup') : null
    return draft ? formFromDraft(draft) : null
  })
  const [form, setForm] = useState<Form>(() => resumed ?? EMPTY_FORM)
  const [index, setIndex] = useState(() => (resumed ? stepsFor(resumed.dating).indexOf('account') : 0))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(false)
  const [photoUri, setPhotoUri] = useState<string | null>(null)
  // Stops a double tap from opening Google's chooser (and creating the account) twice.
  const creating = useRef(false)

  const steps = useMemo<Step[]>(() => stepsFor(form.dating), [form.dating])
  const step = steps[index]
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }))

  function validate(): string {
    const age = Number(form.age)
    switch (step) {
      case 'name':
        return form.name.trim().length >= 2 ? '' : 'Tell us what to call you.'
      case 'age':
        return Number.isInteger(age) && age >= 18 && age <= 100 ? '' : 'TwoTickets is for people 18 and over.'
      case 'country':
        return form.country.trim().length >= 2 ? '' : 'Where are you based?'
      case 'here':
        return form.dating === null ? 'Pick one. You can change it later.' : ''
      case 'identity':
        if (!form.gender) return 'Choose how you identify.'
        return form.interestedIn.length ? '' : 'Choose who you would like to meet.'
      case 'account':
        if (!googleEnabled) return 'Sign-up isn’t open in this test version yet.'
        return form.terms ? '' : 'Please accept the Terms and Privacy Policy.'
      default:
        return ''
    }
  }

  async function createAccount() {
    if (creating.current) return
    creating.current = true
    setBusy(true)
    try {
      // The Home Screen web app leaves for Google's page: the answers go with it and come back filled in.
      const idToken = await getGoogleIdToken({ purpose: 'signup', draft: form })
      if (!idToken) return
      // The wizard's answers stay on screen if anything fails, so trying again needs no retyping.
      const data = await googleSignIn(idToken, {
        name: form.name.trim(),
        age: Number(form.age),
        country: form.country.trim(),
        datingEnabled: Boolean(form.dating),
        ...(form.dating ? { gender: form.gender, interestedIn: form.interestedIn } : {}),
        termsAccepted: true,
        ...(form.friendCode.trim() ? { referralCode: form.friendCode.trim().toUpperCase() } : {})
      })
      await setSession(data.token, data.user, data.platform, data.refreshToken)
      setCreated(true)
      haptic.success()
      // An account already existed for this Google account: it's signed in, and the wizard is done.
      if (!data.isNew) {
        const destination = takeDestination()
        return destination ? router.replace(destination as never) : router.replace('/(tabs)/home')
      }
      setIndex((i) => i + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account')
    } finally {
      creating.current = false
      setBusy(false)
    }
  }

  // Back from Google's page in the Home Screen web app: create the account with the answers (after this first render).
  useEffect(() => {
    if (!resumed || !googleRedirectWaiting('signup')) return
    const timer = setTimeout(() => createAccount(), 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])

  async function next() {
    const problem = validate()
    setError(problem)
    if (problem) {
      haptic.warning()
      return
    }
    if (step === 'account') return createAccount()
    if (step === 'photo') return router.replace('/(tabs)/home')
    setIndex((i) => Math.min(i + 1, steps.length - 1))
  }

  function back() {
    setError('')
    // Opened straight from a link (web version) there's nothing to go back to: go to the welcome screen.
    if (index === 0) return router.canGoBack() ? router.back() : router.replace('/welcome')
    setIndex((i) => i - 1)
  }

  // Android's Back button steps back through the questions like the on-screen arrow, instead of closing
  // the wizard and losing the answers. On the photo step the account already exists: Back goes home.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (busy) return true
        if (step === 'photo' || created) {
          router.replace('/(tabs)/home')
          return true
        }
        if (index === 0) return false
        setError('')
        setIndex((i) => i - 1)
        return true
      })
      return () => sub.remove()
    }, [busy, step, created, index, router])
  )

  async function pickPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true })
    const asset = result.assets?.[0]
    if (result.canceled || !asset?.base64) return
    setBusy(true)
    setError('')
    try {
      await apiFetch('/users/avatar', {
        method: 'POST',
        body: JSON.stringify({ imageBase64: asset.base64, contentType: asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg' })
      })
      setPhotoUri(asset.uri)
      await refreshUser().catch(() => null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Try another photo.')
    } finally {
      setBusy(false)
    }
  }

  const progress = ((index + 1) / steps.length) * 100

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        {!created ? (
          <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
        ) : (
          <View style={styles.backBtn} />
        )}
        <View style={{ flex: 1 }}>
          <ProgressBar value={progress} height={6} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {step === 'name' && (
          <>
            <Text style={type.h1}>What should we call you?</Text>
            <TextInput style={styles.bigInput} value={form.name} onChangeText={(name) => set({ name })} placeholder="Your first name" placeholderTextColor={colors.faint} autoFocus autoCapitalize="words" returnKeyType="next" onSubmitEditing={next} maxLength={80} />
            <Text style={type.small}>This is how you&apos;ll appear on your taste profile.</Text>
          </>
        )}

        {step === 'age' && (
          <>
            <Text style={type.h1}>How old are you, {form.name.trim().split(' ')[0]}?</Text>
            <TextInput style={styles.bigInput} value={form.age} onChangeText={(age) => set({ age: age.replace(/[^0-9]/g, '') })} placeholder="Age" placeholderTextColor={colors.faint} keyboardType="number-pad" autoFocus maxLength={3} returnKeyType="next" onSubmitEditing={next} />
            <Text style={type.small}>TwoTickets is 18+. We show your age on your profile.</Text>
          </>
        )}

        {step === 'country' && (
          <>
            <Text style={type.h1}>Where are you based?</Text>
            <TextInput style={styles.bigInput} value={form.country} onChangeText={(country) => set({ country })} placeholder="Country" placeholderTextColor={colors.faint} autoFocus autoCapitalize="words" returnKeyType="next" onSubmitEditing={next} maxLength={80} />
            <View style={styles.chips}>
              {QUICK_COUNTRIES.map((country) => (
                <Chip key={country} label={country} selected={form.country.trim().toLowerCase() === country.toLowerCase()} onPress={() => set({ country })} accessibilityRole="radio" />
              ))}
            </View>
            <Text style={type.small}>So your films and the people you meet are close to home.</Text>
          </>
        )}

        {step === 'here' && (
          <>
            <Text style={type.h1}>What brings you here?</Text>
            <Option
              emoji="🍿"
              title="Films and film friends"
              body="Rate the daily ten, build your taste profile and see how you match with friends."
              selected={form.dating === false}
              onPress={() => set({ dating: false })}
            />
            <Option
              emoji="🎟️"
              title="Films, friends and maybe someone special"
              body={
                inPeopleArea(form.country)
                  ? 'Everything above. When People opens, we’ll also introduce you to people who could be more than friends, ranked by taste, not looks.'
                  : `Everything above. People is starting in ${PEOPLE_COUNTRIES.join(', ')}; pick this to be ready when it reaches you.`
              }
              selected={form.dating === true}
              onPress={() => set({ dating: true })}
            />
            <Text style={type.small}>You can change this anytime in Settings.</Text>
          </>
        )}

        {step === 'identity' && (
          <>
            <Text style={type.h1}>A little about you</Text>
            <Text style={type.label}>I am a</Text>
            <View style={styles.chips}>
              {GENDER_OPTIONS.map(({ value, label }) => (
                <Chip key={value} label={label} selected={form.gender === value} onPress={() => set({ gender: value })} accessibilityRole="radio" />
              ))}
            </View>
            <Text style={[type.label, { marginTop: 12 }]}>Show me</Text>
            <View style={styles.chips}>
              {GENDER_OPTIONS.map(({ value, plural }) => (
                <Chip key={value} label={plural} selected={form.interestedIn.includes(value)} onPress={() => set({ interestedIn: toggleInList(form.interestedIn, value) })} accessibilityRole="checkbox" />
              ))}
            </View>
            <Text style={type.small}>Used only when People opens. You&apos;ll only see people who&apos;d want to see you too.</Text>
          </>
        )}

        {step === 'account' && (
          <>
            <Text style={type.h1}>Save your taste</Text>
            <Text style={type.body}>
              {googleEnabled
                ? 'Create your account with Google. No new password to remember.'
                : 'Sign-up isn’t open in this test version yet. Already have an account? Log in instead.'}
            </Text>
            <TextInput style={styles.input} value={form.friendCode} onChangeText={(friendCode) => set({ friendCode })} placeholder="Friend's code (optional)" placeholderTextColor={colors.faint} autoCapitalize="characters" autoCorrect={false} />
            <Pressable style={styles.termsRow} onPress={() => set({ terms: !form.terms })} accessibilityRole="checkbox" accessibilityState={{ checked: form.terms }}>
              <View style={[styles.checkbox, form.terms && styles.checkboxOn]}>{form.terms && <Ionicons name="checkmark" size={14} color={colors.onLime} />}</View>
              <Text style={styles.termsText}>
                I&apos;m 18+ and accept the{' '}
                <Text style={styles.link} onPress={() => Linking.openURL(String(Constants.expoConfig?.extra?.termsUrl))}>Terms</Text> (zero tolerance for abuse) and the{' '}
                <Text style={styles.link} onPress={() => Linking.openURL(String(Constants.expoConfig?.extra?.privacyPolicyUrl))}>Privacy Policy</Text>.
              </Text>
            </Pressable>
          </>
        )}

        {step === 'photo' && (
          <>
            <Text style={type.h1}>Add a photo</Text>
            <Text style={type.body}>
              {form.dating
                ? 'Optional for now. When People opens, a photo is how someone special finds you.'
                : 'Optional. It helps friends find you.'}
            </Text>
            <Pressable onPress={pickPhoto} style={styles.photoPick} accessibilityRole="button" accessibilityLabel="Choose a photo">
              {photoUri ? <Avatar uri={photoUri} name={form.name} size={168} ring /> : (
                <View style={styles.photoEmpty}>
                  <Ionicons name="camera-outline" size={36} color={colors.lime} />
                  <Text style={[type.small, { color: colors.soft }]}>Tap to choose</Text>
                </View>
              )}
            </Pressable>
          </>
        )}

        {!!error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        {step === 'photo' ? (
          <>
            <Button title={photoUri ? "Let's go" : 'Upload a photo'} icon={photoUri ? 'arrow-forward' : 'image-outline'} loading={busy} onPress={photoUri ? next : pickPhoto} />
            {!photoUri && <Button title="Skip for now" variant="ghost" onPress={() => router.replace('/(tabs)/home')} />}
          </>
        ) : (
          <Button title={step === 'account' ? 'Continue with Google' : 'Continue'} icon={step === 'account' ? 'logo-google' : 'arrow-forward'} loading={busy} disabled={step === 'account' && !googleEnabled} onPress={next} />
        )}
        {step === 'account' && !googleEnabled && (
          <Button title="Log in" variant="ghost" onPress={() => router.replace('/login')} />
        )}
        {index === 0 && <Button title="I already have an account" variant="ghost" onPress={() => router.replace('/login')} />}
      </View>
    </KeyboardAvoidingView>
  )
}

function Option({ emoji, title, body, selected, onPress }: { emoji: string; title: string; body: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptic.select()
        onPress()
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[styles.option, selected && styles.optionOn]}
    >
      <Text style={styles.optionEmoji}>{emoji}</Text>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={type.h3}>{title}</Text>
        <Text style={type.small}>{body}</Text>
      </View>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? colors.lime : colors.faint} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  backBtn: { width: 32 },
  body: { padding: 24, gap: 16, flexGrow: 1 },
  bigInput: { fontFamily: fonts.display, fontSize: 30, color: colors.text, borderBottomWidth: 2, borderBottomColor: colors.lime, paddingVertical: 10 },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text, paddingHorizontal: 16, paddingVertical: 15, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.border, padding: 18 },
  optionOn: { borderColor: colors.lime, backgroundColor: 'rgba(255, 113, 91, 0.07)' },
  optionEmoji: { fontSize: 34 },
  termsRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  checkbox: { width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxOn: { backgroundColor: colors.lime, borderColor: colors.lime },
  termsText: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 19 },
  link: { color: colors.text, textDecorationLine: 'underline' },
  photoPick: { alignSelf: 'center', marginTop: 12 },
  photoEmpty: { width: 168, height: 168, borderRadius: 84, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.card },
  error: { color: colors.red, fontSize: 14 },
  footer: { paddingHorizontal: 24, gap: 4 }
})
