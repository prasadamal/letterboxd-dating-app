import type { Tabs } from 'expo-router'
import type { ComponentProps } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { appleBrowser } from '../../lib/appleBrowser'
import { haptic } from '../../lib/haptics'
import { menuBarGap } from '../../lib/screenSize'
import { colors, fonts } from '../../lib/theme'
import { DrawnText } from './DrawnText'

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

/** Height of the floating bar plus its gap from the bottom edge: tab screens leave this much room. */
export const TAB_BAR_SPACE = 96

const gapBelow = (bottomInset: number) => menuBarGap(bottomInset, Platform.OS === 'ios' || appleBrowser())

/** The room the bar really takes from the bottom of the screen, for a page that ends right above it. */
export const tabBarRoom = (bottomInset: number) => gapBelow(bottomInset) + 74

/**
 * The tab bar as a pill floating over the content: the same shape and behaviour as Wayfare's (the Ariyoo
 * family look), in TwoTickets' midnight and coral. Tabs hidden with `href: null` are skipped.
 */
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  const routes = state.routes.filter((route) => {
    const options = descriptors[route.key]?.options as { href?: unknown; tabBarItemStyle?: { display?: string } } | undefined
    return options?.href !== null && options?.tabBarItemStyle?.display !== 'none'
  })

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: gapBelow(insets.bottom) }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        {routes.map((route) => {
          const options = descriptors[route.key].options
          const focused = state.routes[state.index]?.key === route.key
          const color = focused ? colors.lime : colors.muted
          const label = typeof options.title === 'string' ? options.title : route.name
          const badge = options.tabBarBadge
          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
            if (!focused && !event.defaultPrevented) {
              haptic.select()
              navigation.navigate(route.name, route.params)
            }
          }
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              aria-selected={focused}
              accessibilityLabel={label}
              style={({ pressed }) => [styles.tab, focused && styles.tabOn, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}
            >
              <View>
                {options.tabBarIcon?.({ focused, color, size: 23 })}
                {badge != null && (
                  <View style={styles.badge}>
                    <DrawnText style={styles.badgeText}>{String(badge)}</DrawnText>
                  </View>
                )}
              </View>
              <Text style={[styles.label, { color }, focused && styles.labelOn]} numberOfLines={1} maxFontSizeMultiplier={routes.length > 4 ? 1.15 : 1.25}>
                {label}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    padding: 6,
    gap: 4,
    minWidth: 260,
    maxWidth: 420,
    width: '86%',
    borderRadius: 30,
    backgroundColor: 'rgba(36, 33, 44, 0.96)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    // A soft shadow lifts the bar off the page.
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: Platform.OS === 'android' ? 10 : 0
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 7, borderRadius: 24 },
  tabOn: { backgroundColor: 'rgba(255, 113, 91, 0.14)' },
  label: { fontFamily: fonts.semi, fontSize: 11, marginTop: 2 },
  labelOn: { fontFamily: fonts.bold },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, color: colors.onLime }
})
