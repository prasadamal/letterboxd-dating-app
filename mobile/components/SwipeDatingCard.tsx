import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Animated, PanResponder, StyleSheet, Text } from 'react-native'
import { cardDrag } from '../lib/cardDrag'
import { haptic } from '../lib/haptics'
import { useScreenSize } from '../lib/screenSize'
import { colors, fonts } from '../lib/theme'
import type { DatingProfile } from '../lib/types'
import { TasteProfileCard } from './TasteProfileCard'

type Props = {
  profile: DatingProfile
  onSwipe: (action: 'like' | 'pass') => void
  // The page scrolls vertically; it is locked while a horizontal drag is in progress.
  onDragChange?: (dragging: boolean) => void
  actions?: ReactNode
  /** While a decision is saving the card can't be dragged into another one. */
  disabled?: boolean
}

const SWIPE_THRESHOLD = 110

export function SwipeDatingCard({ profile, onSwipe, onDragChange, actions, disabled = false }: Props) {
  const { width } = useScreenSize()
  const [position] = useState(() => new Animated.ValueXY())
  // The latest props for the drag handlers, updated after each render (never during one).
  const latest = useRef({ onSwipe, onDragChange, width, disabled })
  useLayoutEffect(() => {
    latest.current = { onSwipe, onDragChange, width, disabled }
  })
  const fired = useRef(false)

  const responder = useMemo(() => {
    const drag = cardDrag()
    return PanResponder.create({
      // Only horizontal drags: vertical ones scroll the profile.
      onMoveShouldSetPanResponder: (_, g) => {
        if (latest.current.disabled || fired.current || Math.abs(g.dx) <= 10 || Math.abs(g.dx) <= Math.abs(g.dy) * 1.5) return false
        drag.take(g)
        return true
      },
      onPanResponderGrant: () => latest.current.onDragChange?.(true),
      onPanResponderMove: (_, g) => {
        const { x, y } = drag.moved(g)
        position.setValue({ x, y: y * 0.15 })
      },
      onPanResponderRelease: (_, g) => {
        latest.current.onDragChange?.(false)
        const { x, y } = drag.moved(g)
        const action = x > SWIPE_THRESHOLD ? 'like' : x < -SWIPE_THRESHOLD ? 'pass' : null
        if (!action) {
          Animated.spring(position, { toValue: { x: 0, y: 0 }, friction: 6, useNativeDriver: true }).start()
          return
        }
        fired.current = true
        haptic.swipe()
        // Save straight away, so the Like / Pass buttons are locked during the fly-out (a quick tap
        // there used to save the other answer). The card stays off-screen: the next profile mounts as a
        // new card, and if the save fails the card comes back (see the effect below).
        latest.current.onSwipe(action)
        const away = (action === 'like' ? 1 : -1) * latest.current.width * 1.4
        Animated.timing(position, { toValue: { x: away, y: y * 0.15 }, duration: 200, useNativeDriver: true }).start()
      },
      onPanResponderTerminate: () => {
        latest.current.onDragChange?.(false)
        Animated.spring(position, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start()
      }
    })
  }, [position])

  // The save finished and this same profile is still showing (it failed): bring the card back.
  useEffect(() => {
    if (disabled || !fired.current) return
    fired.current = false
    Animated.spring(position, { toValue: { x: 0, y: 0 }, friction: 6, useNativeDriver: true }).start()
  }, [disabled, position])

  const rotate = position.x.interpolate({ inputRange: [-width, 0, width], outputRange: ['-10deg', '0deg', '10deg'] })
  const likeOpacity = position.x.interpolate({ inputRange: [20, SWIPE_THRESHOLD], outputRange: [0, 1], extrapolate: 'clamp' })
  const passOpacity = position.x.interpolate({ inputRange: [-SWIPE_THRESHOLD, -20], outputRange: [1, 0], extrapolate: 'clamp' })

  return (
    <Animated.View style={{ transform: [...position.getTranslateTransform(), { rotate }] }} {...responder.panHandlers}>
      <TasteProfileCard profile={profile} actions={actions} />
      <Animated.View pointerEvents="none" style={[styles.stamp, styles.like, { opacity: likeOpacity }]}>
        <Text style={[styles.stampText, { color: colors.lime }]} maxFontSizeMultiplier={1.2}>LIKE</Text>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.stamp, styles.pass, { opacity: passOpacity }]}>
        <Text style={[styles.stampText, { color: colors.red }]} maxFontSizeMultiplier={1.2}>PASS</Text>
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  stamp: { position: 'absolute', top: 90, borderWidth: 4, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.25)' },
  like: { left: 24, borderColor: colors.lime, transform: [{ rotate: '-14deg' }] },
  pass: { right: 24, borderColor: colors.red, transform: [{ rotate: '14deg' }] },
  stampText: { fontFamily: fonts.display, fontSize: 40, letterSpacing: 2 }
})
