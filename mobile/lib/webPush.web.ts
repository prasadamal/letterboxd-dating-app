// Notifications in the web version: a browser's own (Web Push), also when TwoTickets is closed. On an iPhone they work for
// TwoTickets on the Home Screen, from iOS 16.4. public/sw.js shows them; server/services/webPushService.js sends them.
// A browser may only ask at a tap, and asks once, so they are switched on with a button (components/NotificationsCard.tsx)
// and not by themselves at sign-in as on phones. After that a browser is registered anew at each start, like a phone.
import type { NotificationData, WebPushState } from './webPush'
import { isStandalone } from './installApp'

export type { NotificationData, WebPushState } from './webPush'

const WANTED = 'twotickets_web_push_wanted'
const wanted = () => {
  try {
    return localStorage.getItem(WANTED) === '1'
  } catch {
    return false
  }
}
export function stopWantingWebPush() {
  try {
    localStorage.removeItem(WANTED)
  } catch {
    // storage off: it wasn't noted either
  }
}

const possible = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export function webPushState(): WebPushState {
  if (typeof window === 'undefined') return 'none'
  // iPadOS says "Macintosh"; its touch screen gives it away.
  const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  if (iPhone && !isStandalone()) return 'home-screen-first'
  if (!possible()) return 'none'
  if (Notification.permission === 'denied') return 'blocked'
  return wanted() && Notification.permission === 'granted' ? 'on' : 'off'
}

/** The browser's own question. Call it straight from a tap: Safari doesn't ask otherwise. */
export async function askForWebPush(): Promise<boolean> {
  if (!possible() || (await Notification.requestPermission()) !== 'granted') return false
  try {
    localStorage.setItem(WANTED, '1')
  } catch {
    return false // It couldn't be switched off again, or be told to the server at the next start.
  }
  return true
}

const toBytes = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const toText = (bytes: ArrayBuffer | null | undefined) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes ?? new ArrayBuffer(0)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** This browser's helper, or null when it doesn't get going (a private window, a full phone). */
const helper = (): Promise<ServiceWorkerRegistration | null> =>
  Promise.race([navigator.serviceWorker.ready, new Promise<null>((resolve) => setTimeout(() => resolve(null), 15_000))])

/**
 * This browser's address for notifications, in the form the server keeps (server/lib/webPushToken.js), or null when they
 * aren't switched on here. Signs up again when the browser forgot it, or when the server has a new key.
 */
export async function webPushToken(publicKey: () => Promise<string>): Promise<string | null> {
  if (webPushState() !== 'on') return null
  const key = await publicKey()
  const push = (await helper())?.pushManager
  if (!push) return null
  let signed = await push.getSubscription()
  if (signed && toText(signed.options.applicationServerKey) !== key) {
    await signed.unsubscribe()
    signed = null
  }
  signed ??= await push.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) })
  const address = { e: signed.endpoint, p: toText(signed.getKey('p256dh')), a: toText(signed.getKey('auth')) }
  return `webpush:${toText(new TextEncoder().encode(JSON.stringify(address)).buffer)}`
}

/** Ends this browser's address. Nothing sent to it arrives any more, also when the server hasn't heard of it yet. */
export async function endWebPush(): Promise<void> {
  if (!possible()) return
  const registration = await navigator.serviceWorker.getRegistration()
  await (await registration?.pushManager.getSubscription())?.unsubscribe()
  for (const shown of (await registration?.getNotifications()) ?? []) shown.close()
  clearIconNumber()
}

/** Someone tapped a notification while TwoTickets was open. (When it was closed, sw.js opens the right address.) */
export function onWebNotificationOpened(open: (data: NotificationData) => void): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => undefined
  const heard = (event: MessageEvent) => {
    if (event.data?.type !== 'twotickets-open') return
    event.ports[0]?.postMessage('opened')
    open(event.data.data ?? {})
  }
  navigator.serviceWorker.addEventListener('message', heard)
  navigator.serviceWorker.startMessages?.()
  return () => navigator.serviceWorker.removeEventListener('message', heard)
}

/** The number on the Home Screen icon (sw.js counts it up) means "new since you last looked". */
export function clearIconNumber() {
  if (typeof navigator !== 'undefined' && 'clearAppBadge' in navigator) navigator.clearAppBadge().catch(() => undefined)
}
if (typeof document !== 'undefined') {
  const looked = () => {
    if (document.visibilityState === 'visible') clearIconNumber()
  }
  document.addEventListener('visibilitychange', looked)
  looked()
}
