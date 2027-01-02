import type { Href } from 'expo-router'

/**
 * Back to the page somebody came from, when they are done here. A page that a browser loaded again, or that a link opened, has
 * nothing behind it: going back did nothing there, and it looked as if nothing had been saved. Then to where the page belongs.
 */
export function leave(router: { canGoBack: () => boolean; back: () => void; replace: (to: Href) => void }, home: Href) {
  if (router.canGoBack()) router.back()
  else router.replace(home)
}
