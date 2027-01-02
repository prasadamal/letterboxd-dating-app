import { LinearGradient } from 'expo-linear-gradient'
import { useState } from 'react'
import { Image, PixelRatio, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { posterArt, posterTitleSize } from '../../lib/posterArt'
import { posterAt } from '../../lib/posterSize'
import { fonts } from '../../lib/theme'
import { DrawnText } from './DrawnText'

type Film = { id: number; title: string; year?: number | null; genres?: string[]; origin_language?: string; poster_url?: string | null }

/** Loads a poster that is about to be shown at this width, so that it is there at once. */
export function loadPosterAhead(film: Film, width: number) {
  if (film.poster_url) Image.prefetch(posterAt(film.poster_url, width, PixelRatio.get())).catch(() => undefined)
}

// Typographic poster: a genre gradient, the year up top and the title set big, like a minimalist one-sheet.
export function Poster({
  film,
  width,
  height,
  variant = 'full',
  style,
  yearInset = 0
}: {
  film: Film
  width: number
  height?: number
  variant?: 'full' | 'thumb'
  style?: StyleProp<ViewStyle>
  // Room to leave before the year, for a badge pinned on the poster's top-left corner (the top-four number).
  yearInset?: number
}) {
  const art = posterArt(film)
  const h = height ?? Math.round(width * 1.45)
  // The picture that couldn't be loaded: a poster that gets another film tries that one's.
  const [failed, setFailed] = useState<string | null>(null)
  // A real poster when the film has a free one (public domain, from Wikimedia Commons); the typographic
  // poster stays underneath while it loads and if it fails.
  const photo =
    film.poster_url && failed !== film.poster_url ? (
      <Image
        source={{ uri: posterAt(film.poster_url, width, PixelRatio.get()) }}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        onError={() => setFailed(film.poster_url || null)}
        accessibilityIgnoresInvertColors
      />
    ) : null
  if (variant === 'thumb') {
    return (
      <LinearGradient colors={art.colors} start={art.start} end={art.end} style={[styles.thumb, { width, height: h, borderRadius: Math.round(width * 0.2) }, style]}>
        <DrawnText selectable={false} style={[styles.thumbLetter, { fontSize: Math.round(width * 0.42) }]} numberOfLines={1}>
          {film.title.replace(/^(The|A|An) /i, '').charAt(0).toUpperCase()}
        </DrawnText>
        {photo}
      </LinearGradient>
    )
  }
  // Small posters (e.g. the welcome wall) drop the brand mark and the language, and scale the type down.
  const small = width < 180
  const padding = small ? (width < 80 ? Math.max(6, Math.round(width * 0.12)) : 12) : 20
  const titleSize = posterTitleSize(film.title, width, padding)
  const meta = (small ? [film.genres?.[0]] : [film.genres?.[0], film.origin_language]).filter(Boolean).join(' · ')
  return (
    <LinearGradient colors={art.colors} start={art.start} end={art.end} style={[styles.poster, { width, height: h, padding }, style]}>
      <View style={[styles.topRow, yearInset ? { paddingLeft: yearInset } : null]}>
        <DrawnText selectable={false} style={[styles.year, small && styles.yearSmall]}>{film.year || ''}</DrawnText>
        {!small && <DrawnText selectable={false} style={styles.brand}>twotickets</DrawnText>}
      </View>
      {/* Oversized faint year as texture. */}
      <DrawnText selectable={false} style={[styles.watermark, { fontSize: Math.round(width * 0.42) }]} numberOfLines={1}>
        {String(film.year || '').slice(-2)}
      </DrawnText>
      <View style={[styles.bottom, small && { gap: 4 }]}>
        <DrawnText selectable={false} style={[styles.title, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.04) }]} numberOfLines={4}>
          {film.title}
        </DrawnText>
        {!!meta && <DrawnText selectable={false} style={[styles.meta, small && styles.metaSmall]} numberOfLines={1}>{meta.toUpperCase()}</DrawnText>}
      </View>
      {photo}
    </LinearGradient>
  )
}

const styles = StyleSheet.create({
  poster: { borderRadius: 28, padding: 20, justifyContent: 'space-between', overflow: 'hidden' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  year: { fontFamily: fonts.bold, color: 'rgba(255,255,255,0.92)', fontSize: 16, letterSpacing: 1 },
  yearSmall: { fontSize: 11, letterSpacing: 0.5 },
  brand: { fontFamily: fonts.semi, color: 'rgba(255,255,255,0.55)', fontSize: 10, letterSpacing: 1.2 },
  watermark: { position: 'absolute', right: -8, top: '28%', fontFamily: fonts.display, color: 'rgba(255,255,255,0.10)', letterSpacing: -6 },
  bottom: { gap: 10 },
  title: { fontFamily: fonts.display, color: '#fff', letterSpacing: -1 },
  meta: { fontFamily: fonts.semi, color: 'rgba(255,255,255,0.8)', fontSize: 12, letterSpacing: 1.6 },
  metaSmall: { fontSize: 8, letterSpacing: 0.8 },
  thumb: { alignItems: 'center', justifyContent: 'center' },
  thumbLetter: { fontFamily: fonts.display, color: 'rgba(255,255,255,0.92)' }
})
