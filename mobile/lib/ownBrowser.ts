// Only the web version can be open inside another app's browser (lib/ownBrowser.web.ts).
import type { InAppBrowser } from './inAppBrowser'

export function currentInAppBrowser(): InAppBrowser | null {
  return null
}
export function addressFor(_page: 'login' | 'signup'): string {
  return ''
}
export function stayInThisBrowser() {}
export function openInOwnBrowser(_address: string, _phone: InAppBrowser['phone']) {}
export async function copyText(_text: string): Promise<boolean> {
  return false
}
