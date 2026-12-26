import { useRef, useState } from 'react'
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native'
import { ageRange } from '../lib/ageRange'
import { apiFetch } from '../lib/api'
import { useAuth } from '../lib/auth'
import { haptic } from '../lib/haptics'
import { hasMeetIdentity, SEEN_ONCE_IN } from '../lib/meetState'
import { usePlatform } from '../lib/platform'
import { GENDER_OPTIONS, toggleInList } from '../lib/profileOptions'
import { colors, radii, type } from '../lib/theme'
import type { Gender } from '../lib/types'
import { Button, Card, Chip } from './ui'

// Who you are and who you'd like to meet, in Settings and behind "Count me in" on People. `joining`: saving also
// switches Meet people on. Belongs inside a page that makes room for the keyboard.
export function MeetPreferences({ joining, action, onSaved }: { joining: boolean; action: string; onSaved: () => void }) {
  const { user, refreshUser } = useAuth()
  const { platform } = usePlatform()
  // Someone who hasn't said who they are yet starts with nothing chosen. The server fills in a stand-in for
  // "Show me" (everyone, when there's no gender yet) that the member never picked, so it isn't shown as theirs.
  const chosen = Boolean(user && hasMeetIdentity(user))
  const [gender, setGender] = useState<Gender | null>(user?.gender === 'other' ? 'nonbinary' : (user?.gender as Gender | null) ?? null)
  const [interestedIn, setInterestedIn] = useState<Gender[]>(chosen ? user?.interested_in || [] : [])
  const [minAge, setMinAge] = useState(String(user?.discovery_prefs?.minAge || 18))
  const [maxAge, setMaxAge] = useState(String(user?.discovery_prefs?.maxAge || 99))
  const [minScore, setMinScore] = useState(user?.discovery_prefs?.minScore ? String(user.discovery_prefs.minScore) : '')
  // Sign-up doesn't ask for an age, and meeting people needs one (18+), so it's asked here.
  const [myAge, setMyAge] = useState(user?.age ? String(user.age) : '')
  const [saving, setSaving] = useState(false)
  // React state alone doesn't stop a second tap in the same moment.
  const busy = useRef(false)
  if (!user) return null

  async function save() {
    if (busy.current) return
    if (!gender) return Alert.alert('Choose how you identify')
    if (!interestedIn.length) return Alert.alert('Show me', 'Choose at least one group you would like to meet.')
    const age = Number(myAge)
    const askAge = !user?.age
    if (askAge && !(Number.isInteger(age) && age >= 18 && age <= 100)) return Alert.alert('Your age', 'Dates on TwoTickets are for people 18 and over.')
    const range = ageRange(minAge, maxAge)
    setMinAge(String(range.minAge))
    setMaxAge(String(range.maxAge))
    busy.current = true
    setSaving(true)
    try {
      await apiFetch('/users/profile', {
        method: 'PUT',
        body: JSON.stringify({
          gender,
          interestedIn,
          ...(askAge ? { age } : {}),
          ...(joining ? { datingEnabled: true } : {}),
          discoveryPrefs: {
            ...range,
            countries: user?.discovery_prefs?.countries || [],
            minScore: Math.min(95, Math.max(0, Number(minScore) || 0))
          }
        })
      })
      await refreshUser()
    } catch (err) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Try again')
      return
    } finally {
      busy.current = false
      setSaving(false)
    }
    haptic.success()
    onSaved()
  }

  return (
    <Card>
      {!platform?.datingLaunched ? (
        <Text style={type.small}>Meet people hasn&apos;t opened yet. Nothing here is shown to anyone until it does.</Text>
      ) : (
        joining && <Text style={type.small}>{SEEN_ONCE_IN}</Text>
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
      <Button title={action} size="md" loading={saving} onPress={save} />
    </Card>
  )
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ageRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ageInput: { backgroundColor: colors.cardHigh, borderRadius: radii.sm, color: colors.text, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, minWidth: 72, textAlign: 'center' },
  plusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }
})
