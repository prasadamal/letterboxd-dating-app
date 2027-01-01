import Ionicons from '@expo/vector-icons/Ionicons'
import Constants from 'expo-constants'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, Image, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import { FeedbackSheet } from '../components/FeedbackSheet'
import { InstallAppCard } from '../components/InstallAppCard'
import { NotificationsCard } from '../components/NotificationsCard'
import { MeetPreferences } from '../components/MeetPreferences'
import { Button, Card, FormScroll, FromAriyoo, SectionTitle, Tag, Toggle } from '../components/ui'
import { apiFetch } from '../lib/api'
import { APP_VERSION } from '../lib/appVersion'
import { screenNote } from '../lib/wholeScreen'
import { appleEnabled, appleGoodbyeCode, askApple } from '../lib/appleAuth'
import { useAuth } from '../lib/auth'
import { getGoogleIdToken, googleCredentials, googleEnabled, googleRedirectWaiting } from '../lib/googleAuth'
import { haptic } from '../lib/haptics'
import { WEB_URL } from '../lib/profileOptions'
import { colors, fonts, radii, type } from '../lib/theme'
import { confirmMakePublic } from '../lib/tasteCardConsent'

function Row({ icon, title, subtitle, right, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void }) {
  const content = (
    <>
      {/* Hidden from VoiceOver, which reads a row as one name and would stop at each icon. */}
      <Ionicons name={icon} size={20} color={colors.soft} accessibilityElementsHidden />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {!!subtitle && <Text style={type.small}>{subtitle}</Text>}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.faint} accessibilityElementsHidden /> : null)}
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
  const [loggingOut, setLoggingOut] = useState(false)
  const loggingOutRef = useRef(false)
  const [deleting, setDeleting] = useState(false)
  const deletingRef = useRef(false)
  const [needIdentity, setNeedIdentity] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const connecting = useRef(false)
  const [connectingTo, setConnectingTo] = useState<'google' | 'apple' | null>(null)

  // Back from Google's page with a fresh start (web version on a phone), finish connecting it (after this first render).
  useEffect(() => {
    if (!googleRedirectWaiting('connect')) return
    const timer = setTimeout(() => connectGoogle(), 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])

  if (!user) return null
  const datingOn = user.dating_enabled !== false

  async function update(body: Record<string, unknown>) {
    try {
      await apiFetch('/users/profile', { method: 'PUT', body: JSON.stringify(body) })
      await refreshUser()
      haptic.success()
    } catch (err) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Try again')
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
    setConnectingTo('google')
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
      setConnectingTo(null)
    }
  }

  // The same with Apple, on the iPhone.
  async function connectApple() {
    if (connecting.current) return
    connecting.current = true
    setConnectingTo('apple')
    try {
      const signIn = await askApple()
      if (!signIn) return
      await apiFetch('/auth/apple/connect', { method: 'POST', body: JSON.stringify({ idToken: signIn.idToken, secret: signIn.secret }) })
      await refreshUser()
      haptic.success()
      Alert.alert('Apple connected', 'You can now sign in with Apple.')
    } catch (err) {
      Alert.alert('Could not connect Apple', err instanceof Error ? err.message : 'Try again')
    } finally {
      connecting.current = false
      setConnectingTo(null)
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

  // Deleting the account also ends its Sign in with Apple, which only Apple's own sheet can confirm. False: the member
  // closed that sheet. Anything else that goes wrong here doesn't stop the deletion.
  async function sayGoodbyeToApple(): Promise<boolean> {
    if (!appleEnabled || !user?.apple_connected) return true
    const code = await appleGoodbyeCode()
    if (code) await apiFetch('/auth/apple/revoke', { method: 'POST', body: JSON.stringify({ code }) }).catch(() => null)
    return code !== null
  }

  function deleteAccount() {
    const withApple = appleEnabled && user?.apple_connected ? ' Apple will ask you to confirm.' : ''
    Alert.alert('Delete account', `This permanently deletes your profile, photos, ratings, matches and messages. It cannot be undone.${withApple}`, [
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
            if (!(await sayGoodbyeToApple())) {
              deletingRef.current = false
              setDeleting(false)
              Alert.alert('Account not deleted', 'Confirm with Apple to delete your account. Nothing was deleted.')
              return
            }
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
        <Pressable style={[styles.here, !datingOn && !needIdentity && styles.hereOn]} onPress={chooseFilmsOnly} accessibilityRole="radio" aria-checked={!datingOn && !needIdentity}>
          <Text style={styles.hereEmoji}>🍿</Text>
          <Text style={styles.hereTitle}>Films + friends</Text>
        </Pressable>
        <Pressable style={[styles.here, (datingOn || needIdentity) && styles.hereOn]} onPress={chooseDating} accessibilityRole="radio" aria-checked={datingOn || needIdentity}>
          <Text style={styles.hereEmoji}>🎟️</Text>
          <Text style={styles.hereTitle}>+ Someone special</Text>
        </Pressable>
      </View>

      {showPrefs && (
        <>
          <SectionTitle title={needIdentity ? 'Set up someone special' : 'Who you’d like to meet'} />
          <MeetPreferences
            joining={needIdentity}
            action={needIdentity ? 'Switch it on' : 'Save preferences'}
            onSaved={() => (needIdentity ? setNeedIdentity(false) : Alert.alert('Preferences saved'))}
          />
        </>
      )}

      <SectionTitle title="Privacy" />
      <Card style={styles.group}>
        <Row
          icon="globe-outline"
          title="Public taste card"
          subtitle="Off: nobody can open your link. On: anyone with it sees your first name, personality, picks, top genres and counts. Never your email, exact location or chats."
          right={<Toggle accessibilityLabel="Public taste card" value={Boolean(user.taste_card_public)} onValueChange={setTasteCardPublic} />}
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
        {(appleEnabled || user.apple_connected) && (
          <Row
            icon="logo-apple"
            title="Apple"
            subtitle={user.apple_connected ? 'Sign in with Apple on an iPhone' : 'Connect to sign in with Apple'}
            right={
              user.apple_connected ? (
                <Tag label="Connected" tone="green" icon="checkmark" />
              ) : (
                <Button title="Connect" accessibilityLabel="Connect Apple" size="sm" variant="secondary" loading={connectingTo === 'apple'} disabled={connectingTo !== null} onPress={connectApple} />
              )
            }
          />
        )}
        {(googleEnabled || user.google_connected) && (
          <Row
            icon="logo-google"
            title="Google"
            // Apple's button is only in the iPhone app, so whoever joined with it needs Google to get in anywhere else.
            subtitle={user.google_connected ? 'Sign in with Google' : user.apple_connected ? 'Connect to sign in on other phones and the web too' : 'Connect to sign in with Google'}
            right={
              user.google_connected ? (
                <Tag label="Connected" tone="green" icon="checkmark" />
              ) : (
                <Button title="Connect" accessibilityLabel="Connect Google" size="sm" variant="secondary" loading={connectingTo === 'google'} disabled={connectingTo !== null} onPress={connectGoogle} />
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

      {/* Web version only: in a browser tab, how to put it on the Home Screen; and its notifications. */}
      <InstallAppCard place="settings" />
      <NotificationsCard place="settings" />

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
      {/* Only on an iPhone's Home Screen: which height iOS gave the page, for when something ends in the wrong place. */}
      {screenNote() ? <Text style={styles.version}>{screenNote()}</Text> : null}
      <Text style={styles.credits}>Film data from Wikidata. Posters from TMDB, the OMDb API and Wikimedia Commons; poster artwork belongs to its rights holders.</Text>
      {/* TMDB's rules: its logo, smaller than our own name, and this sentence word for word. */}
      <Image source={require('../assets/tmdb-logo.png')} style={styles.tmdb} resizeMode="contain" accessibilityLabel="TMDB" />
      <Text style={styles.credits}>This product uses the TMDB API but is not endorsed or certified by TMDB.</Text>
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
  group: { padding: 6, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 12 },
  rowTitle: { fontFamily: fonts.semi, color: colors.text, fontSize: 15 },
  version: { color: colors.faint, fontSize: 12, textAlign: 'center', marginTop: 8 },
  credits: { color: colors.faint, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 6, paddingHorizontal: 12 },
  tmdb: { width: 36, height: 26, alignSelf: 'center', marginTop: 12 }
})
