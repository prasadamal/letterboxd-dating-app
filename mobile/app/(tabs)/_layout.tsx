import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router'
import type { ComponentProps } from 'react'
import type { ColorValue } from 'react-native'
import { useAuth } from '../../lib/auth'
import { usePlatform } from '../../lib/platform'
import { FloatingTabBar } from '../../components/ui'
import { colors } from '../../lib/theme'

type IconName = ComponentProps<typeof Ionicons>['name']
const icon =
  (outline: IconName, filled: IconName) =>
  function TabIcon({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) { return (
    <Ionicons name={focused ? filled : outline} size={size} color={color} />
  ) }

export default function TabsLayout() {
  const { platform } = usePlatform()
  const { user } = useAuth()
  // Dates are opt-in ("Who you want to meet: film friends / friends + dates"). People who paused dates
  // keep Chats while they still have matches.
  const datingOn = user?.dating_enabled !== false
  const showChats = Boolean(platform?.datingLaunched) && (datingOn || Boolean(platform?.hasMatches))

  return (
    <Tabs
      // The bar floats over the content as a pill (the Ariyoo family look, shared with Wayfare); tab
      // screens leave TAB_BAR_SPACE at the bottom.
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: { position: 'absolute' },
        tabBarActiveTintColor: colors.lime,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg }
      }}
    >
      <Tabs.Screen name="home" options={{ title: 'Today', tabBarIcon: icon('ticket-outline', 'ticket') }} />
      <Tabs.Screen name="taste" options={{ title: 'Explore', tabBarIcon: icon('compass-outline', 'compass') }} />
      <Tabs.Screen
        name="dating"
        // People is for everyone: film friends first, dates for those who want them, and "coming soon"
        // until meeting new people opens. (The route keeps its old name for links and notifications.)
        options={{ title: 'People', tabBarIcon: icon('people-outline', 'people') }}
      />
      <Tabs.Screen
        name="messages"
        options={{ title: 'Chats', tabBarIcon: icon('chatbubbles-outline', 'chatbubbles'), href: showChats ? undefined : null }}
      />
      <Tabs.Screen name="profile" options={{ title: 'You', tabBarIcon: icon('person-circle-outline', 'person-circle') }} />
      <Tabs.Screen name="matches" options={{ href: null }} />
      <Tabs.Screen name="discover" options={{ href: null }} />
    </Tabs>
  )
}
