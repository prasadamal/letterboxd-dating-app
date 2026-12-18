// The web version as a Home Screen app (ariyoo.app/twotickets).
// - isStandalone(): opened from the Home Screen (or installed on a computer), not in a browser tab.
// - useInstallHelp(): how this browser puts TwoTickets on the Home Screen, or null when it is already there
//   or the browser can't. Chrome and Edge (Android, computers) have an install prompt; Safari on iPhone has
//   only Share → Add to Home Screen, so the app shows those steps.
// public/register-sw.js keeps Chrome's install prompt (beforeinstallprompt) as soon as the page loads, before
// this code has arrived, and announces it with the 'twotickets-installprompt' event.
import { useEffect, useState } from 'react'

export type InstallHelp = { kind: 'prompt' | 'ios' | 'ios-other-browser' | 'android' }

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
type InstallWindow = Window & { twotickets?: { installPrompt?: PromptEvent | null; installed?: boolean } }

const DISMISS_KEY = 'twotickets_install_card_dismissed'

function shared(): NonNullable<InstallWindow['twotickets']> {
  const w = window as InstallWindow
  if (!w.twotickets) w.twotickets = {}
  return w.twotickets
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  try {
    if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true
    return ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches)
  } catch {
    return false
  }
}

function currentHelp(): InstallHelp | null {
  if (typeof window === 'undefined' || isStandalone() || shared().installed) return null
  if (shared().installPrompt) return { kind: 'prompt' }
  const ua = navigator.userAgent
  // iPadOS asks for the desktop site and says "Macintosh"; touch points give it away.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  if (ios) {
    // Apps' own browsers (Instagram, Facebook…) have no Add to Home Screen.
    if (/FBAN|FBAV|Instagram|Line\/|Snapchat|LinkedInApp|GSA\//.test(ua)) return { kind: 'ios-other-browser' }
    return { kind: 'ios' }
  }
  if (/Android/.test(ua)) return { kind: 'android' }
  // Computers without an install prompt (Safari, Firefox): nothing to show.
  return null
}

export function useInstallHelp(): InstallHelp | null {
  const [help, setHelp] = useState<InstallHelp | null>(() => currentHelp())
  useEffect(() => {
    const update = () => setHelp(currentHelp())
    window.addEventListener('twotickets-installprompt', update)
    window.addEventListener('appinstalled', update)
    update()
    return () => {
      window.removeEventListener('twotickets-installprompt', update)
      window.removeEventListener('appinstalled', update)
    }
  }, [])
  return help
}

/** Chrome's own "Install TwoTickets?" question. True when the member installed it. */
export async function promptInstall(): Promise<boolean> {
  const event = shared().installPrompt
  if (!event) return false
  // Each prompt can be shown once.
  shared().installPrompt = null
  try {
    await event.prompt()
    const choice = await event.userChoice
    if (choice.outcome === 'accepted') shared().installed = true
    window.dispatchEvent(new Event('twotickets-installprompt'))
    return choice.outcome === 'accepted'
  } catch {
    window.dispatchEvent(new Event('twotickets-installprompt'))
    return false
  }
}

export function installCardDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissInstallCard() {
  try {
    localStorage.setItem(DISMISS_KEY, '1')
  } catch {
    // storage off: it shows again next time
  }
}
