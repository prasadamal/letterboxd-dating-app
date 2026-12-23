import { Ionicons } from '@expo/vector-icons'
import Constants from 'expo-constants'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, Linking, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { FeedbackSheet } from '../components/FeedbackSheet'
import { InstallAppCard } from '../components/InstallAppCard'
import { Button, Card, Chip, FormScroll, FromAriyoo, SectionTitle, Tag } from '../components/ui'
import { apiFetch } from '../lib/api'
import { APP_VERSION } from '../lib/appVersion'
import { useAuth } from '../lib/auth'
import { usePlatform } from '../lib/platform'
import { getGoogleIdToken, googleCredentials, googleEnabled, googleRedirectWaiting } from '../lib/googleAuth'
import { haptic } from '../lib/haptics'
import { ageRange } from '../lib/ageRange'
import { GENDER_OPTIONS, WEB_URL, toggleInList } from '../lib/profileOptions'
import { colors, fonts, radii, type } from '../lib/theme'
import { confirmMakePublic } from '../lib/tasteCardConsent'
import type { Gender } from '../lib/types'

function Row({ icon, title, subtitle, right, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void }) {
  const content = (
    <>
      <Ionicons name={icon} size={20} color={colors.soft} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {!!subtitle && <Text style={type.small}>{subtitle}</Text>}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.faint} /> : null)}
    </>
  )
  if (!onPress) return <View style={styles.row}>{content}</View>
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      {content}
    </Pressable>
  )
}

// The form starts from the saved account, so it waits for it: opened from a link or a notification
// before the account had loaded, the dating preferences showed (and saved back) the defaults
// instead of what was saved. Same pattern as Edit profile.
export default function SettingsScreen() {
  const { user } = useAuth()
  if (!user) return null
  return <SettingsForm key={user.id} />
}

function SettingsForm() {
  const router = useRouter()
  const { user, refreshUser, signOut } = useAuth()
  const { platform } = usePlatform()
  const [loggingOut, setLoggingOut] = useState(false)
  const loggingOutRef = useRef(false)
  const [deleting, setDeleting] = useState(false)
  const deletingRef = useRef(false)
  const [gender, setGender] = useState<Gender | null>(user?.gender === 'other' ? 'nonbinary' : (user?.gender as Gender | null) ?? null)
  const [interestedIn, setInterestedIn] = useState<Gender[]>(user?.interested_in || [])
  const [minAge, setMinAge] = useState(String(user?.discovery_prefs?.minAge || 18))
  const [maxAge, setMaxAge] = useState(String(user?.discovery_prefs?.maxAge || 99))
  const [minScore, setMinScore] = useState(user?.discovery_prefs?.minScore ? String(user.discovery_prefs.minScore) : '')
  const [needIdentity, setNeedIdentity] = useState(false)
  // Sign-up asks for age now, but older accounts may have none; dates need it (18+), so it's asked here.
  const [myAge, setMyAge] = useState(user?.age ? String(user.age) : '')
  const [saving, setSaving] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const connecting = useRef(false)
  const [connectingGoogle, setConnectingGoogle] = useState(false)

  // Back from Google's page with a fresh start (web version on a phone), finish connecting it (after this first render).
  useEffect(() => {
    if (!googleRedirectWaiting('connect')) return
    const timer = setTimeout(() => connectGoogle(), 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])

  if (!user) return null
  const datingOn = user.dating_enabled !== false

  async function update(body: Record<string, unknown>, success?: string) {
    setSaving(true)
    try {
      await apiFetch('/users/profile', { method: 'PUT', body: JSON.stringify(body) })
      await refreshUser()
      haptic.success()
      if (success) Alert.alert(success)
      return true
    } catch (err) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Try again')
      return false
    } finally {
      setSaving(false)
    }
  }

  function chooseFilmsOnly() {
    if (!datingOn) return
    Alert.alert('Switch off someone special?', "You'll stop being shown to people who could be more than friends. Your film friends, matches and chats stay, and you can switch back anytime.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Switch off', onPress: () => update({ datingEnabled: false }) }
    ])
  }

  function chooseDating() {
    if (datingOn) return
    if (!user?.gender || !user?.age) {
      setNeedIdentity(true)
      return
    }
    update({ datingEnabled: true })
  }

  async function savePreferences() {
    if (!gender) return Alert.alert('Choose how you identify')
    if (!interestedIn.length) return Alert.alert('Show me', 'Choose at least one group you would like to meet.')
    const age = Number(myAge)
    const askAge = !user?.age
    if (askAge && !(Number.isInteger(age) && age >= 18 && age <= 100)) return Alert.alert('Your age', 'Dates on TwoTickets are for people 18 and over.')
    const range = ageRange(minAge, maxAge)
    setMinAge(String(range.minAge))
    setMaxAge(String(range.maxAge))
    const ok = await update({
      gender,
      interestedIn,
      ...(askAge ? { age } : {}),
      ...(needIdentity ? { datingEnabled: true } : {}),
      discoveryPrefs: {
        ...range,
        countries: user?.discovery_prefs?.countries || [],
        minScore: Math.min(95, Math.max(0, Number(minScore) || 0))
      }
    }, needIdentity ? undefined : 'Preferences saved')
    if (ok) setNeedIdentity(false)
  }

  // Turning it on is a deliberate yes (the same question as on the You tab); turning it off is immediate.
  async function setTasteCardPublic(isPublic: boolean) {
    if (isPublic && !(await confirmMakePublic())) return
    try {
      await apiFetch('/users/taste-card', { method: 'PUT', body: JSON.stringify({ public: isPublic }) })
      await refreshUser()
    } catch (err) {
      Alert.alert('Could not update', err instanceof Error ? err.message : 'Try again')
    }
  }

  // Connect Google, so this account can also sign in with Google. A ref stops a double tap.
  async function connectGoogle() {
    if (connecting.current) return
    connecting.current = true
    setConnectingGoogle(true)
    try {
      const idToken = await getGoogleIdToken({ purpose: 'connect' })
      if (!idToken) return
      const data = await apiFetch<{ email: string }>('/auth/google/connect', { method: 'POST', body: JSON.stringify(googleCredentials(idToken)) })
      await refreshUser()
      haptic.success()
      Alert.alert('Google connected', `You can now sign in with ${data.email}.`)
    } catch (err) {
      Alert.alert('Could not connect Google', err instanceof Error ? err.message : 'Try again')
    } finally {
      connecting.current = false
      setConnectingGoogle(false)
    }
  }

  async function requestVerification() {
    try {
      await apiFetch('/users/verification/request', { method: 'POST', body: JSON.stringify({ notes: 'Requested from Settings' }) })
      await refreshUser()
      Alert.alert('Request sent', 'Our team will review your profile.')
    } catch (err) {
      Alert.alert('Could not submit', err instanceof Error ? err.message : 'Try again')
    }
  }

  function deleteAccount() {
    Alert.alert('Delete account', 'This permanently deletes your profile, photos, ratings, matches and messages. It cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          // A sleeping server can take a minute: the button shows it is working, and a second tap does nothing.
          if (deletingRef.current) return
          deletingRef.current = true
          setDeleting(true)
          try {
            await apiFetch('/safety/account', { method: 'DELETE' })
          } catch (err) {
            deletingRef.current = false
            setDeleting(false)
            Alert.alert('Could not delete account', err instanceof Error ? err.message : 'Try again')
            return
          }
          // Deleted. The button stays busy while the phone signs out.
          await signOut()
          router.replace('/welcome')
        }
      }
    ])
  }

  const showPrefs = datingOn || needIdentity
  const verification =
    user.verification_status === 'verified' ? 'Verified' : user.verification_status === 'pending' ? 'Under review' : 'Not verified'

  return (
    <FormScroll style={styles.screen} contentContainerStyle={styles.content}>
      <SectionTitle title="What brings you here" />
      <View style={styles.hereRow}>
        <Pressable style={[styles.here, !datingOn && !needIdentity && styles.hereOn]} onPress={chooseFilmsOnly} accessibilityRole="radio" accessibilityState={{ selected: !datingOn }}>
          <Text style={styles.hereEmoji}>🍿</Text>
          <Text style={styles.hereTitle}>Films + friends</Text>
        </Pressable>
        <Pressable style={[styles.here, (datingOn || needIdentity) && styles.hereOn]} onPress={chooseDating} accessibilityRole="radio" accessibilityState={{ selected: datingOn }}>
          <Text style={styles.hereEmoji}>🎟️</Text>
          <Text style={styles.hereTitle}>+ Someone special</Text>
        </Pressable>
      </View>

      {showPrefs && (
        <>
          <SectionTitle title={needIdentity ? 'Set up someone special' : 'Who you’d like to meet'} />
          <Card>
            {!platform?.datingLaunched && (
              <Text style={type.small}>People hasn&apos;t opened yet. Nothing here is shown to anyone until it does.</Text>
            )}
            {!user.age && (
              <>
                <Text style={type.label}>My age</Text>
                <TextInput style={[styles.ageInput, { alignSelf: 'flex-start' }]} value={myAge} onChangeText={(v) => setMyAge(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={3} placeholder="18+" placeholderTextColor={colors.faint} accessibilityLabel="Your age" />
              </>
            )}
            <Text style={type.label}>I am a</Text>
            <View style={styles.chips}>
              {GENDER_OPTIONS.map(({ value, label }) => (
                <Chip key={value} label={label} selected={gender === value} onPress={() => setGender(value)} accessibilityRole="radio" />
              ))}
            </View>
            <Text style={type.label}>Show me</Text>
            <View style={styles.chips}>
              {GENDER_OPTIONS.map(({ value, plural }) => (
                <Chip key={value} label={plural} selected={interestedIn.includes(value)} onPress={() => setInterestedIn((list) => toggleInList(list, value))} accessibilityRole="checkbox" />
              ))}
            </View>
            <Text style={type.label}>Age range</Text>
            <View style={styles.ageRow}>
              <TextInput style={styles.ageInput} value={minAge} onChangeText={setMinAge} keyboardType="number-pad" maxLength={3} accessibilityLabel="Minimum age" />
              <Text style={type.small}>to</Text>
              <TextInput style={styles.ageInput} value={maxAge} onChangeText={setMaxAge} keyboardType="number-pad" maxLength={3} accessibilityLabel="Maximum age" />
            </View>
            {/* Shown only to Plus members. There is no purchase screen yet, and the stores reject
                apps that advertise a paid feature people cannot buy. */}
            {user.plus?.active ? (
              <>
                <View style={styles.plusRow}>
                  <Text style={type.label}>Minimum taste match</Text>
                </View>
                <TextInput style={styles.ageInput} value={minScore} onChangeText={setMinScore} keyboardType="number-pad" placeholder="e.g. 70" placeholderTextColor={colors.faint} maxLength={2} accessibilityLabel="Minimum taste match percent" />
              </>
            ) : null}
            <Button title={needIdentity ? 'Switch it on' : 'Save preferences'} size="md" loading={saving} onPress={savePreferences} />
          </Card>
        </>
      )}

      <SectionTitle title="Privacy" />
      <Card style={styles.group}>
        <Row
          icon="globe-outline"
          title="Public taste card"
          subtitle="Off: nobody can open your link. On: anyone with it sees your first name, personality, picks, top genres and counts. Never your email, exact location or chats."
          right={<Switch accessibilityLabel="Public taste card" value={Boolean(user.taste_card_public)} onValueChange={setTasteCardPublic} trackColor={{ true: colors.lime, false: colors.cardHigh }} thumbColor="#fff" />}
        />
      </Card>

      <SectionTitle title="Account" />
      <Card style={styles.group}>
        <Row
          icon="people-outline"
          title="Your friend code"
          subtitle={user.referral_code || '…'}
          right={
            <Button title="Share" size="sm" variant="secondary" disabled={!user.referral_code} onPress={() => Share.share({ message: `Add me on TwoTickets with code ${user.referral_code} and see how our film taste matches 🎬 ${WEB_URL}` }).catch(() => null)} />
          }
        />
        <Row icon="mail-outline" title="Email" subtitle={user.email} right={user.email_verified ? <Tag label="Verified" tone="green" icon="checkmark" /> : undefined} />
        {(googleEnabled || user.google_connected) && (
          <Row
            icon="logo-google"
            title="Google"
            subtitle={user.google_connected ? 'Sign in with Google' : 'Connect to sign in with Google'}
            right={
              user.google_connected ? (
                <Tag label="Connected" tone="green" icon="checkmark" />
              ) : (
                <Button title="Connect" size="sm" variant="secondary" loading={connectingGoogle} disabled={connectingGoogle} onPress={connectGoogle} />
              )
            }
          />
        )}
        <Row
          icon="shield-checkmark-outline"
          title="Profile verification"
          subtitle={verification}
          right={user.verification_status === 'verified' || user.verification_status === 'pending' ? undefined : <Button title="Request" size="sm" variant="secondary" onPress={requestVerification} />}
        />
      </Card>

      {/* Web version in a browser tab only. */}
      <InstallAppCard place="settings" />

      <SectionTitle title="Your films" />
      <Card style={styles.group}>
        <Row icon="download-outline" title="Import from Letterboxd" subtitle="Ratings, liked films, diary and watchlist" onPress={() => router.push('/import-letterboxd')} />
      </Card>

      <SectionTitle title="Support" />
      <Card style={styles.group}>
        <Row icon="chatbox-ellipses-outline" title="Send feedback" onPress={() => setFeedbackOpen(true)} />
        <Row icon="document-text-outline" title="Privacy Policy" onPress={() => Linking.openURL(String(Constants.expoConfig?.extra?.privacyPolicyUrl))} />
        <Row icon="reader-outline" title="Terms of Service" onPress={() => Linking.openURL(String(Constants.expoConfig?.extra?.termsUrl))} />
        <Row icon="help-buoy-outline" title="Contact support" onPress={() => Linking.openURL(`mailto:${Constants.expoConfig?.extra?.supportEmail}`)} />
      </Card>

      <Button
        title="Log out"
        variant="secondary"
        icon="log-out-outline"
        loading={loggingOut}
        disabled={loggingOut || deleting}
        onPress={async () => {
          // One sign-out per tap: a sleeping server can take a while, and repeated taps ran it again.
          if (loggingOutRef.current) return
          loggingOutRef.current = true
          setLoggingOut(true)
          try {
            await signOut()
            router.replace('/welcome')
          } finally {
            loggingOutRef.current = false
            setLoggingOut(false)
          }
        }}
      />
      <Button title="Delete account" variant="danger" onPress={deleteAccount} loading={deleting} disabled={deleting || loggingOut} />
      <FromAriyoo style={{ marginTop: 12 }} />
      <Text style={styles.version}>TwoTickets {APP_VERSION}</Text>
      <Text style={styles.credits}>Film data from Wikidata. Posters from the OMDb API and Wikimedia Commons; poster artwork belongs to its rights holders.</Text>
      <FeedbackSheet visible={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </FormScroll>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  hereRow: { flexDirection: 'row', gap: 10 },
  here: { flex: 1, alignItems: 'center', gap: 6, backgroundColor: colors.card, borderRadius: radii.lg, borderWidth: 1.5, borderColor: colors.border, paddingVertical: 18, paddingHorizontal: 8 },
  hereOn: { borderColor: colors.lime, backgroundColor: 'rgba(255,113,91,0.07)' },
  hereEmoji: { fontSize: 30 },
  hereTitle: { fontFamily: fonts.bold, color: colors.text, fontSize: 15, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ageRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ageInput: { backgroundColor: colors.cardHigh, borderRadius: radii.sm, color: colors.text, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, minWidth: 72, textAlign: 'center' },
  plusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  group: { padding: 6, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 12 },
  rowTitle: { fontFamily: fonts.semi, color: colors.text, fontSize: 15 },
  version: { color: colors.faint, fontSize: 12, textAlign: 'center', marginTop: 8 },
  credits: { color: colors.faint, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 6, paddingHorizontal: 12 }
})
