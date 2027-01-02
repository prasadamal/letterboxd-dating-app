import Ionicons from '@expo/vector-icons/Ionicons'
import * as ImagePicker from 'expo-image-picker'
import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FilmPicksPicker } from '../components/FilmPicksPicker'
import { PromptsEditor } from '../components/PromptsEditor'
import { Avatar, Button, KeyboardRoom, RoomScroll, SectionTitle, useKeyboardOpen } from '../components/ui'
import { apiFetch } from '../lib/api'
import { useAuth } from '../lib/auth'
import { chooserAlwaysAnswers } from '../lib/fileChooser'
import { haptic } from '../lib/haptics'
import { leave } from '../lib/leave'
import { photoToSend } from '../lib/profilePhoto'
import { colors, radii, type } from '../lib/theme'
import type { ProfilePrompt } from '../lib/types'

// The form copies the profile into its fields once, so it is only created after the profile has
// loaded (after a restart or a deep link it arrives a moment later); otherwise every field would
// start blank and Save would erase the member's name and country.
export default function EditProfileScreen() {
  const { user } = useAuth()
  if (!user) return null
  return <EditProfileForm key={user.id} />
}

function EditProfileForm() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const typing = useKeyboardOpen()
  const { user, refreshUser } = useAuth()
  const [name, setName] = useState(user?.name || '')
  const savedCountry = user?.country || user?.city || ''
  const [country, setCountry] = useState(savedCountry)
  const [bio, setBio] = useState(user?.bio || '')
  const [prompts, setPrompts] = useState<ProfilePrompt[]>((user?.prompts || []).map(({ key, answer }) => ({ key, answer })))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  // One photo and one save at a time, whatever the taps (React state lands a frame late).
  const choosingPhoto = useRef(false)
  const savingRef = useRef(false)

  if (!user) return null

  async function pickPhoto() {
    if (choosingPhoto.current) return
    choosingPhoto.current = chooserAlwaysAnswers
    try {
      // The system photo picker needs no library permission. It only cuts the photo square (a browser not even that);
      // lib/profilePhoto makes it small.
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 })
      const asset = result.assets?.[0]
      if (result.canceled || !asset) return
      choosingPhoto.current = true
      setUploading(true)
      await apiFetch('/users/avatar', { method: 'POST', body: JSON.stringify(await photoToSend(asset)) })
      await refreshUser()
      haptic.success()
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Try a smaller photo')
    } finally {
      choosingPhoto.current = false
      setUploading(false)
    }
  }

  async function save() {
    if (savingRef.current) return
    if (name.trim().length < 2) return Alert.alert('Your name', 'Use at least two letters, so friends know who you are.')
    savingRef.current = true
    setSaving(true)
    try {
      await apiFetch('/users/profile', {
        method: 'PUT',
        // Sent only when changed; empty takes the country off the profile.
        body: JSON.stringify({ name: name.trim(), ...(country.trim() !== savedCountry ? { country: country.trim() } : {}), bio: bio.trim(), prompts: prompts.filter((p) => p.answer.trim()) })
      })
      await refreshUser()
      haptic.success()
      leave(router, '/(tabs)/profile')
    } catch (err) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Try again')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <KeyboardRoom style={styles.screen}>
      <RoomScroll contentContainerStyle={styles.content}>
        <Pressable onPress={pickPhoto} disabled={uploading} style={styles.photo} accessibilityRole="button" accessibilityLabel={uploading ? 'Uploading your photo' : 'Change photo'} aria-busy={uploading}>
          <Avatar uri={user.photo_url} name={user.name} size={124} ring />
          <View style={styles.photoBadge}>
            {uploading ? <ActivityIndicator size="small" color={colors.onLime} /> : <Ionicons name="camera" size={16} color={colors.onLime} />}
          </View>
        </Pressable>
        <Text style={[type.small, { textAlign: 'center' }]} accessibilityLiveRegion="polite">
          {uploading ? 'Uploading your photo…' : user.photo_url ? 'Tap to change your photo' : user.dating_enabled !== false ? 'Add a photo to appear to people you could date' : 'Add a photo so friends can find you'}
        </Text>

        <SectionTitle title="About you" />
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Name" placeholderTextColor={colors.faint} maxLength={80} />
        <TextInput style={styles.input} value={country} onChangeText={setCountry} placeholder="Country (optional)" placeholderTextColor={colors.faint} maxLength={80} />
        <TextInput style={[styles.input, styles.multiline]} value={bio} onChangeText={setBio} placeholder="One line about you and films" placeholderTextColor={colors.faint} multiline maxLength={280} />

        <SectionTitle title="Your picks" subtitle="Two films you love most, two you can’t stand" />
        <FilmPicksPicker user={user} onSaved={refreshUser} />

        <SectionTitle title="Film prompts" />
        <PromptsEditor prompts={prompts} onChange={setPrompts} />
      </RoomScroll>
      <View style={[styles.footer, { paddingBottom: (typing ? 0 : insets.bottom) + 12 }]}>
        <Button title="Save" icon="checkmark" loading={saving} onPress={save} />
      </View>
    </KeyboardRoom>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, gap: 12, paddingBottom: 40 },
  photo: { alignSelf: 'center' },
  photoBadge: { position: 'absolute', right: 4, bottom: 4, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.bg },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, color: colors.text, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16 },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  footer: { paddingHorizontal: 20, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg }
})
