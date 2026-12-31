import { Platform, useWindowDimensions } from 'react-native'
import { wholeHeight } from './wholeScreen'

// On a computer or tablet the web version is a phone-width column in the middle of the window (the
// "min-width: 600px" rule in public/index.html): 480px with a 1px line down each side.
export const WEB_COLUMN_FROM = 600
export const WEB_COLUMN_WIDTH = 478

/** Narrower than this, what stands side by side elsewhere goes under each other, so names and titles keep their room. */
export const SMALL_PHONE = 360

/** The width the app really has: the column on a wide browser window, the whole window everywhere else. */
export function appWidth(windowWidth: number, web: boolean) {
  return web && windowWidth >= WEB_COLUMN_FROM ? WEB_COLUMN_WIDTH : windowWidth
}

/** The clock's strip on the tallest iPhones is 62 points; an open keyboard takes far more than this. */
const CLOCK_STRIP = 66

/**
 * The height of an iPhone's screen, when the app is opened from the Home Screen and has all of it (lib/wholeScreen.web.ts);
 * 0 when that isn't sure. Then the page may say less, by the clock's strip. Only what can be nothing else counts: the phone
 * is upright, the page lies behind the clock over the whole width, no more than the clock's strip is missing, and the
 * browser itself says that a full screen is that tall.
 */
export function wholeScreenHeight(page: { width: number; height: number; fullHeight: number; clock: number; screenWidth: number; screenHeight: number }) {
  const tall = Math.max(page.screenWidth, page.screenHeight)
  const narrow = Math.min(page.screenWidth, page.screenHeight)
  const missing = tall - page.height
  const upright = page.width === narrow && page.clock >= 20
  return upright && missing >= 0 && missing <= page.clock + 4 && Math.abs(page.fullHeight - tall) <= 1 ? tall : 0
}

/** The height screens reckon with: the whole one, unless a keyboard takes part of it. */
export function appHeight(told: number, whole: number) {
  return whole && whole - told <= CLOCK_STRIP ? whole : told
}

/**
 * The menu bar's distance from the bottom of the screen. Over an iPhone's home line it stands a little into that strip, as
 * the bars of iPhone apps do; Android's own bar must stay free.
 */
export function menuBarGap(bottomInset: number, iphone: boolean) {
  return iphone && bottomInset >= 20 ? bottomInset - 8 : Math.max(bottomInset, 10) + 4
}

/** Use this instead of useWindowDimensions: on a computer the window is far wider than the app. */
export function useScreenSize() {
  const { width, height, fontScale } = useWindowDimensions()
  return { width: appWidth(width, Platform.OS === 'web'), height: appHeight(height, wholeHeight()), fontScale }
}
