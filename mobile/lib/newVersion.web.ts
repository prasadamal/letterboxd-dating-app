import { useSyncExternalStore } from 'react'

// In a browser public/register-sw.js brings new versions: one downloads by itself while the app is open, and a reload opens it.
const ARRIVED = 'twotickets-updated'
const arrived = () => Boolean((window as { twotickets?: { updated?: boolean } }).twotickets?.updated)

function subscribe(changed: () => void) {
  window.addEventListener(ARRIVED, changed)
  return () => window.removeEventListener(ARRIVED, changed)
}

/** True once a newer version of the app is in this browser and only a restart is missing (as on phones, lib/newVersion.ts). */
export const useNewVersion = (): boolean => useSyncExternalStore(subscribe, arrived, () => false)

/** Starts the app again with the new version. */
export async function restartApp(): Promise<void> {
  window.location.reload()
}
