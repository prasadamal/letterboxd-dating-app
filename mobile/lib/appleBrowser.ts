import { Platform } from 'react-native'

/** The web version on an iPhone or iPad (iPads call themselves Macs, but have a touch screen). */
export function appleBrowser() {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}
