// Phone builds are already apps. Only the web version (lib/installApp.web.ts) offers to be put on the Home
// Screen and changes a few things when it has been.
export type InstallHelp = { kind: 'prompt' | 'ios' | 'ios-other-browser' | 'android' }

export function isStandalone(): boolean {
  return false
}
export function useInstallHelp(): InstallHelp | null {
  return null
}
export async function promptInstall(): Promise<boolean> {
  return false
}
export function installCardDismissed(): boolean {
  return true
}
export function dismissInstallCard() {}
