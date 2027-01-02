// A link tapped inside Instagram, Facebook or a similar app opens in that app's own browser. Google signs nobody in
// there ("Error 403: disallowed_useragent",
// https://developers.googleblog.com/2021/06/upcoming-security-changes-to-googles-oauth-2.0-authorization-endpoint.html),
// and Google is the only way to join, so the web version offers the phone's own browser instead of Google's button
// (components/OpenInBrowser.tsx, lib/ownBrowser.web.ts). No browser calls here, so the rules are tested on their own
// (tests/inAppBrowser.test.cjs).

/** The app this page is open in (its name, when it gives one) and the kind of phone. */
export type InAppBrowser = { app: string | null; phone: 'iphone' | 'android' }

// What each app adds to the browser's description of itself. The first match wins: Messenger also says it is Facebook's.
const APPS: [RegExp, string][] = [
  [/Instagram/, 'Instagram'],
  [/Barcelona/, 'Threads'],
  [/Messenger|Orca-Android|FB_IAB\/Orca/i, 'Messenger'],
  [/FBAN|FBAV|FB_IAB|FBIOS/, 'Facebook'],
  [/Snapchat/, 'Snapchat'],
  [/TikTok|musical_ly|BytedanceWebview/i, 'TikTok'],
  [/LinkedInApp/, 'LinkedIn'],
  [/Twitter/, 'X'],
  [/Pinterest/, 'Pinterest'],
  [/Telegram/, 'Telegram'],
  [/WhatsApp/, 'WhatsApp'],
  [/\bLine\//, 'LINE']
]

/** Null in a real browser, on a computer and in TwoTickets on the Home Screen. */
export function inAppBrowserOf(userAgent: string, { touchPoints = 0, onHomeScreen = false } = {}): InAppBrowser | null {
  // iPadOS says "Macintosh"; touch points give it away.
  const apple = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)
  const android = /Android/.test(userAgent)
  if (onHomeScreen || (!apple && !android)) return null
  const app = APPS.find(([mark]) => mark.test(userAgent))?.[1] ?? null
  // Any other app's window: Android marks it "wv", and on an iPhone every real browser says "Safari".
  const unnamed = android ? /; wv\)/.test(userAgent) : !/Safari\//.test(userAgent)
  return app || unnamed ? { app, phone: android ? 'android' : 'iphone' } : null
}

/**
 * iPhone apps that let no button of a page open Safari. Instagram and Facebook shut that way in March 2026
 * (https://github.com/shalanah/inapp-debugger/issues/16); only their own ⋯ menu leads out. Messenger and Telegram still let it through.
 */
export const keepsPeopleInside = ({ app, phone }: InAppBrowser) => phone === 'iphone' && ['Instagram', 'Facebook', 'Threads'].includes(app ?? '')

/** The same address as a link that the phone opens, not the app it is tapped in: Safari on an iPhone, the usual browser on Android. */
export function ownBrowserLink(address: string, phone: InAppBrowser['phone']): string {
  if (phone === 'iphone') return `x-safari-${address}`
  const [scheme, rest] = address.split('://')
  return `intent://${rest}#Intent;scheme=${scheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`
}
