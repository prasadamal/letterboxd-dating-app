// Only the web version can be open inside another app's browser (lib/ownBrowser.web.ts).
import type { InAppBrowser } from './inAppBrowser'

export function currentInAppBrowser(): InAppBrowser | null {
  return null
}
export function addressToOpen(): string {
  return ''
}
export function stayInThisBrowser() {}
export async function openInOwnBrowser(_address: string, _phone: InAppBrowser['phone']): Promise<boolean> {
  return false
}
export async function copyText(_text: string): Promise<boolean> {
  return false
}
