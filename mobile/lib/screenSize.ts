import { Platform, useWindowDimensions } from 'react-native'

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

/** Use this instead of useWindowDimensions: on a computer the window is far wider than the app. */
export function useScreenSize() {
  const { width, height, fontScale } = useWindowDimensions()
  return { width: appWidth(width, Platform.OS === 'web'), height, fontScale }
}
