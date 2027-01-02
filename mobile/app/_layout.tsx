import Ionicons from '@expo/vector-icons/Ionicons'
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter'
import { SpaceGrotesk_500Medium, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk'
import { Fredoka_600SemiBold, Fredoka_700Bold } from '@expo-google-fonts/fredoka'
import { useFonts } from 'expo-font'
import * as Notifications from 'expo-notifications'
import { ErrorBoundary as RouterErrorBoundary, Stack, usePathname, useRouter, type ErrorBoundaryProps, type Href } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { Platform, Pressable, StyleSheet } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { installErrorReports, reportClientError } from '../lib/errorReports'
import { AuthProvider, useAuth } from '../lib/auth'
import { PlatformProvider } from '../lib/platform'
import { installWebPolyfills } from '../lib/webPolyfills'
import { onWebNotificationOpened } from '../lib/webPush'
import { hideWebSplash } from '../lib/webSplash'
import { notificationTarget } from '../lib/notificationTarget'
import { firstOpening } from '../lib/openedNotification'
import { rememberDestination } from '../lib/returnTo'
import { colors, fonts } from '../lib/theme'
import { ClockStrip } from '../components/ui'
import { topTenFonts } from '../components/topTen/look'

// Shows expo-router's recovery screen instead of a white crash if any screen throws while rendering
// (on the web, with the launch screen taken away so it can be seen).
export function ErrorBoundary(props: ErrorBoundaryProps) {
  useEffect(() => hideWebSplash(), [])
  useEffect(() => reportClientError('screen-crash', props.error?.message || 'render error', { stack: props.error?.stack, fatal: true }), [props.error])
  return <RouterErrorBoundary {...props} />
}

SplashScreen.preventAutoHideAsync().catch(() => null)
// Web version only: browser stand-ins for Alert and Share (a no-op on phones).
installWebPolyfills()
// Crash and error reports to our API's logs (lib/errorReports.ts).
installErrorReports()
// Web version only: a signed-out visit to a chat or comparison link opens it after logging in.
rememberDestination()

// Tapping a push notification opens the right place (the server sends { event, fromUserId | peerId }).
// `ready` waits for the navigator and for a signed-in member: the app's screens are closed to signed-out
// navigation (see the Stack below), so opening a chat before the session is restored would do nothing.
// It also waits until the start page (app/index.tsx) has sent the member on to Today. That page asks for Today each time
// it is drawn, so a chat opened at the same moment was replaced by Today now and then.
function useNotificationRouting(ready: boolean) {
  const router = useRouter()
  useEffect(() => {
    // Wait until the navigator is mounted: navigating earlier throws on a cold start from a notification.
    if (!ready) return
    // Stays on a chat that is already on screen; push put a second copy of it on top.
    const go = (data: Record<string, unknown>) => {
      const target = notificationTarget(data)
      if (target) router[target.startsWith('/chat/') ? 'navigate' : 'push'](target as Href)
    }
    if (Platform.OS === 'web') return onWebNotificationOpened(go)
    let live = true
    const open = async (response: Notifications.NotificationResponse | null) => {
      const data = response?.notification.request.content.data
      if (response && data && (await firstOpening(response)) && live) go(data)
    }
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => null)
    const sub = Notifications.addNotificationResponseReceivedListener((response) => void open(response))
    return () => {
      live = false
      sub.remove()
    }
  }, [router, ready])
}

const pushedHeader = {
  headerShown: true,
  headerStyle: { backgroundColor: colors.bg },
  headerShadowVisible: false,
  headerTintColor: colors.text,
  headerTitleStyle: { fontFamily: fonts.bold, fontSize: 18 },
  headerBackButtonDisplayMode: 'minimal' as const
}

// Web version: after a reload, or from a link in a new tab, a screen has nothing behind it and so no back arrow.
// It gets a Home button instead (an app added to an iPhone's Home Screen has no browser buttons to help).
function HomeButton() {
  const router = useRouter()
  return (
    <Pressable onPress={() => router.replace('/')} style={styles.home} accessibilityRole="button" accessibilityLabel="Go to Today">
      <Ionicons name="home-outline" size={22} color={colors.text} />
    </Pressable>
  )
}

// The iPhone shows such a page as a card without an arrow back. Swiping it down closes it, but nothing says so.
function CloseButton() {
  const router = useRouter()
  return (
    <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
      <Ionicons name="close" size={24} color={colors.text} />
    </Pressable>
  )
}

const pushed = (title: string, more: { presentation?: 'modal' } = {}) =>
  ({ navigation }: { navigation: { canGoBack: () => boolean } }) => ({
    ...pushedHeader,
    ...more,
    title,
    ...(Platform.OS === 'web' && !navigation.canGoBack() ? { headerLeft: HomeButton } : {}),
    ...(Platform.OS === 'ios' && more.presentation === 'modal' ? { headerLeft: CloseButton } : {})
  })

function NotificationRouting() {
  const { user, ready } = useAuth()
  const started = usePathname() !== '/'
  useNotificationRouting(ready && Boolean(user) && started)
  return null
}

// Signing in or out changes which screens exist. When a group closes, Expo Router removes its screens
// from the history, so Android Back after signing in can't return to the welcome or log-in screen, and
// Back after signing out can't return into the app.
// Sign-up stays open either way: its last step (the top four) runs after the account is created.
function AppStack() {
  const { user, ready } = useAuth()
  const signedIn = Boolean(user)
  // Web version: the launch screen in index.html stays until the first screen is drawn.
  useEffect(() => {
    if (ready) hideWebSplash()
  }, [ready])
  // Web version: a reload or a link opens straight on a screen (ariyoo.app/twotickets/settings). Until the saved
  // sign-in is restored the signed-in screens are closed, which would send the visitor to Today, so wait.
  // (On phones the splash screen covers this and the app always opens on Today.)
  if (Platform.OS === 'web' && !ready) return null
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
      screenLayout={({ children, options }) => (
        <>
          {children}
          {!options.headerShown && <ClockStrip />}
        </>
      )}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="signup" />
      {/* Shared links: open for everyone, signed in or not. */}
      <Stack.Screen name="taste/[code]" />
      <Stack.Screen name="c/[code]" />
      <Stack.Screen name="c/index" />
      <Stack.Screen name="card/index" />
      <Stack.Screen name="top10/index" />
      <Stack.Screen name="list/index" />
      <Stack.Screen name="+not-found" />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="try" />
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        {/* The name is for the web's back arrow on the screens above it, which read out "(tabs), back". */}
        <Stack.Screen name="(tabs)" options={{ title: 'TwoTickets' }} />
        <Stack.Screen name="pick-four" />
        <Stack.Screen name="meet" options={pushed('Meet people')} />
        <Stack.Screen name="meet-how" options={pushed('Meet people')} />
        <Stack.Screen name="meet-setup" options={pushed('Who you’d like to meet')} />
        <Stack.Screen name="friends" options={pushed('Film friends')} />
        <Stack.Screen name="friend-challenge" options={pushed('Friend challenge')} />
        <Stack.Screen name="card-preview" options={pushed('Taste Card preview')} />
        <Stack.Screen name="stamps" options={pushed('Stamp book')} />
        <Stack.Screen name="watchlist" options={pushed('Watchlist')} />
        <Stack.Screen name="film-list" options={pushed('Film list')} />
        <Stack.Screen name="diary" options={pushed('Film diary')} />
        <Stack.Screen name="diary-log" options={pushed('Log a film', { presentation: 'modal' })} />
        <Stack.Screen name="import-letterboxd" options={pushed('Import from Letterboxd')} />
        <Stack.Screen name="imported-films" options={pushed('Imported films')} />
        <Stack.Screen name="compare/[userId]" options={pushed('')} />
        <Stack.Screen name="settings" options={pushed('Settings')} />
        <Stack.Screen name="edit-profile" options={pushed('Edit profile')} />
        <Stack.Screen name="chat/[userId]" options={pushed('')} />
      </Stack.Protected>
    </Stack>
  )
}

export default function RootLayout() {
  const [loaded, failed] = useFonts({
    ...Ionicons.font,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    Fredoka_600SemiBold,
    Fredoka_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    // The Top 10 game's letters too, on phones, where they are part of the app: its card never shows in other letters
    // first. In a browser each font is a download, so there the game loads them.
    ...(Platform.OS === 'web' ? {} : topTenFonts)
  })
  useEffect(() => {
    if (loaded || failed) SplashScreen.hideAsync().catch(() => null)
  }, [loaded, failed])

  // Fonts are bundled, so this is a frame or two; a missing font falls back to the system font.
  if (!loaded && !failed) return null

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      <AuthProvider>
        <PlatformProvider>
          <AppStack />
          <NotificationRouting />
        </PlatformProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  home: { padding: 11, marginLeft: 5 }
})
