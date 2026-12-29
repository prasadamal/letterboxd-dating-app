// Notifications of the web version (lib/webPush.web.ts). Phones' apps have their own (lib/push.ts): nothing here for them.
/**
 * - "on", "off": this browser gets them, or can.
 * - "blocked": the person said no, or switched them off in the browser's or the phone's settings.
 * - "home-screen-first": an iPhone gives them only to TwoTickets on the Home Screen, not to a page in Safari.
 * - "none": this browser has none.
 */
export type WebPushState = 'on' | 'off' | 'blocked' | 'home-screen-first' | 'none'
export type NotificationData = Record<string, unknown>

export function webPushState(): WebPushState {
  return 'none'
}
export async function askForWebPush(): Promise<boolean> {
  return false
}
export function stopWantingWebPush() {}
export async function webPushToken(_publicKey: () => Promise<string>): Promise<string | null> {
  return null
}
export async function endWebPush(): Promise<void> {}
export function onWebNotificationOpened(_open: (data: NotificationData) => void): () => void {
  return () => undefined
}
export function clearIconNumber() {}
