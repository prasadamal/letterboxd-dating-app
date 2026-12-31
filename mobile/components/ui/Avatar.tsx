import { LinearGradient } from 'expo-linear-gradient'
import { useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { colors, fonts } from '../../lib/theme'
import { DrawnText } from './DrawnText'

const RING: [string, string] = ['#FF715B', '#AC9BEE']
const INITIAL_BACKGROUNDS: [string, string][] = [
  ['#5A4A9E', '#A93D52'],
  ['#8A3B5C', '#C4513F'],
  ['#1F6F5C', '#5A4A9E'],
  ['#3A0CA3', '#4CC9F0'],
  ['#FF5A1F', '#6A1FB8']
]

function initials(name?: string) {
  const parts = String(name || '?').trim().split(/\s+/)
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

function hash(text: string) {
  let h = 0
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0
  return Math.abs(h)
}

// A real photo when there is one, otherwise initials on a colour picked from the name. The initials are also there while a
// photo loads, so a slow connection shows a person and not an empty circle. Optional gradient ring.
export function Avatar({ uri, name, size = 48, ring = false }: { uri?: string | null; name?: string; size?: number; ring?: boolean }) {
  // The photo that couldn't be loaded, so a new one is tried again.
  const [failed, setFailed] = useState<string | null>(null)
  const showPhoto = Boolean(uri) && failed !== uri && !String(uri).includes('dicebear')
  const inner = ring ? size - 6 : size
  const face = (
    <LinearGradient
      colors={INITIAL_BACKGROUNDS[hash(name || '?') % INITIAL_BACKGROUNDS.length]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.initials, { width: inner, height: inner, borderRadius: inner / 2 }]}
    >
      <DrawnText style={[styles.initialsText, { fontSize: Math.round(inner * 0.38) }]} accessibilityLabel={name} accessibilityElementsHidden={showPhoto} importantForAccessibility={showPhoto ? 'no' : 'auto'}>
        {initials(name)}
      </DrawnText>
      {showPhoto ? (
        <Image
          source={{ uri: String(uri) }}
          onError={() => setFailed(String(uri))}
          style={[StyleSheet.absoluteFill, { borderRadius: inner / 2 }]}
          accessibilityLabel={name ? `${name}'s photo` : 'Photo'}
        />
      ) : null}
    </LinearGradient>
  )
  if (!ring) return face
  return (
    <LinearGradient colors={RING} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }]}>
      <View style={{ padding: 2, borderRadius: size / 2, backgroundColor: colors.bg }}>{face}</View>
    </LinearGradient>
  )
}

const styles = StyleSheet.create({
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontFamily: fonts.display, color: '#fff', letterSpacing: -0.5 },
  ring: { alignItems: 'center', justifyContent: 'center', padding: 1 }
})
