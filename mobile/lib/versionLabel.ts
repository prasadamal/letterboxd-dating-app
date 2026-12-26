/** "1.6.8", or "1.6.8+1a2b3c4d" (the start of the update's ID) when the phone runs a quick update. */
export function versionLabel(version: string, update: { isEnabled: boolean; isEmbeddedLaunch: boolean; updateId?: string | null }): string {
  if (!update.isEnabled || update.isEmbeddedLaunch || !update.updateId) return version
  return `${version}+${update.updateId.replace(/-/g, '').slice(0, 8)}`
}
