// The web version, opened inside another app (lib/inAppBrowser.ts): out to the phone's own browser.
import { inAppBrowserOf, ownBrowserLink, type InAppBrowser } from './inAppBrowser'
import { isStandalone } from './installApp'
import { rememberedDestination } from './returnTo'

// Someone chose to try Google here anyway: they aren't asked again until the page loads anew.
let staying = false
export function stayInThisBrowser() {
  staying = true
}

export function currentInAppBrowser(): InAppBrowser | null {
  if (typeof navigator === 'undefined' || staying) return null
  return inAppBrowserOf(navigator.userAgent, { touchPoints: navigator.maxTouchPoints, onHomeScreen: isStandalone() })
}

/** What to open there: the chat or comparison link they came with (this browser's notes stay behind), or the welcome screen. */
export function addressToOpen(): string {
  const base = (process.env.EXPO_PUBLIC_WEB_BASE_URL || '').replace(/\/$/, '')
  return `${window.location.origin}${base}${rememberedDestination() ?? '/'}`
}

// An app that follows the link is gone from the screen well within this.
const LEAVES_WITHIN_MS = 1500

/** Called straight from the tap. False when this page is still in front afterwards: the app ignored the link. */
export async function openInOwnBrowser(address: string, phone: InAppBrowser['phone']): Promise<boolean> {
  const link = document.createElement('a')
  link.href = ownBrowserLink(address, phone)
  document.body.appendChild(link)
  link.click()
  link.remove()
  await new Promise((resolve) => setTimeout(resolve, LEAVES_WITHIN_MS))
  return document.visibilityState === 'hidden'
}

/** Copies text; false when the browser won't. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Apps' own browsers on Android refuse that one; the older way still works there.
  }
  const box = document.createElement('textarea')
  box.value = text
  box.readOnly = true
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px;-webkit-user-select:text;user-select:text'
  // An open panel takes the focus back from anything outside it, and then nothing would be copied.
  const place = document.querySelector('[aria-modal="true"]') ?? document.body
  place.appendChild(box)
  try {
    box.select()
    box.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    box.remove()
  }
}
