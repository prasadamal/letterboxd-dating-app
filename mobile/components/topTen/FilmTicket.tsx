import { useEffect, useState } from 'react'
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native'
import { colors } from '../../lib/theme'
import { DrawnText } from '../ui'
import { board, hand, ink, print, red, stock, ticketSize, tilt } from './look'
import type { TopFilm } from '../../lib/topTen/films2026'

const STUB = 54

export type TicketFilm = Pick<TopFilm, 'id' | 'title'> & Partial<TopFilm>

// One film as a paper ticket: tap it and it gets stamped. `fate` is what the last tap did to it.
export function FilmTicket({ film, width, height, fate, still, from, onPress }: { film: TicketFilm; width: number; height: number; fate: 'picked' | 'passed' | null; still: boolean; from: 'left' | 'right'; onPress: () => void }) {
  // Slides in from its side when a new film takes the place (the parent gives each film its own key).
  const [arrive] = useState(() => new Animated.Value(still ? 1 : 0))
  const [stamp] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (!still) Animated.timing(arrive, { toValue: 1, duration: 190, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
  }, [arrive, still])
  useEffect(() => {
    if (!fate) return
    if (still) stamp.setValue(1)
    else Animated.timing(stamp, { toValue: 1, duration: 130, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }).start()
  }, [fate, stamp, still])

  const size = ticketSize(film.title, width - STUB - 34, height - 68)
  const lean = tilt(film.id)
  return (
    <Animated.View
      style={{
        height,
        opacity: fate === 'passed' ? stamp.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35], extrapolate: 'clamp' }) : arrive,
        transform: [{ translateX: arrive.interpolate({ inputRange: [0, 1], outputRange: [from === 'left' ? -46 : 46, 0] }) }, { rotate: `${lean}deg` }]
      }}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${film.title}${film.by ? `, ${film.by}` : ''}`}
        style={({ pressed }) => [styles.ticket, { backgroundColor: stock(film.id) }, pressed && { transform: [{ scale: 0.98 }] }]}
      >
        <View style={styles.main}>
          <DrawnText selectable={false} style={styles.small} numberOfLines={1}>
            {(film.language || 'Your pick').toUpperCase()} · 2026
          </DrawnText>
          <DrawnText selectable={false} style={[styles.title, { fontSize: size, lineHeight: Math.round(size * 1.14) }]} numberOfLines={3}>
            {film.title.toUpperCase()}
          </DrawnText>
          <DrawnText selectable={false} style={styles.by} numberOfLines={1}>
            {film.by || ' '}
          </DrawnText>
        </View>
        <View style={styles.stub}>
          <View style={styles.perforation} />
          <View style={styles.turned}>
            <DrawnText selectable={false} style={styles.admit}>ADMIT TWO</DrawnText>
          </View>
        </View>
        {/* Punched where the stub tears off. */}
        <View style={[styles.hole, { top: -9 }]} />
        <View style={[styles.hole, { bottom: -9 }]} />
        {fate === 'picked' && (
          <Animated.View style={[styles.stamp, { opacity: stamp, transform: [{ rotate: '-11deg' }, { scale: stamp.interpolate({ inputRange: [0, 1], outputRange: [1.7, 1] }) }] }]}>
            <DrawnText selectable={false} style={styles.stampText}>THIS ONE</DrawnText>
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  // Corners cut by hand: no two the same.
  ticket: { flex: 1, flexDirection: 'row', borderTopLeftRadius: 5, borderTopRightRadius: 3, borderBottomRightRadius: 6, borderBottomLeftRadius: 2, overflow: 'hidden' },
  main: { flex: 1, paddingLeft: 18, paddingRight: 10, paddingVertical: 10, justifyContent: 'space-between' },
  small: { fontFamily: print, fontSize: 12, lineHeight: 18, letterSpacing: 1.4, color: ink, opacity: 0.8 },
  title: { fontFamily: board, color: ink, letterSpacing: 0.4 },
  by: { fontFamily: hand, fontSize: 25, lineHeight: 26, color: '#23346E' },
  stub: { width: STUB, alignItems: 'center', justifyContent: 'center' },
  perforation: { position: 'absolute', left: 0, top: 12, bottom: 12, borderLeftWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(38,32,43,0.5)' },
  turned: { width: 120, alignItems: 'center', transform: [{ rotate: '90deg' }] },
  admit: { fontFamily: print, fontSize: 13, letterSpacing: 2.4, color: ink, opacity: 0.8 },
  hole: { position: 'absolute', right: STUB - 9, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.bg },
  stamp: { position: 'absolute', right: 34, bottom: 18, borderWidth: 3, borderColor: red, borderRadius: 4, paddingHorizontal: 10, paddingVertical: 2 },
  stampText: { fontFamily: board, fontSize: 24, letterSpacing: 1.5, color: red }
})
