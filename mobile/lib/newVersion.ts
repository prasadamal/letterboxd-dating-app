import * as Updates from 'expo-updates'
import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { fitsBuild, runsAlready, runsHere, timeToAsk } from './newVersionRules'
import { colors } from './theme'

// In a browser: lib/newVersion.web.ts.
const onPhone = Updates.isEnabled

/**
 * True once a newer version of the app's own code (docs/production/QUICK_UPDATES.md) is on the phone and only a restart
 * is missing. The app looks for one at every start by itself; an app that stays open for days also looks when it comes
 * back to the front.
 */
export function useNewVersion(): boolean {
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates()
  const [ready, setReady] = useState(false)
  const id = downloadedUpdate?.updateId
  const pending = isUpdatePending && !runsAlready(id, Updates.updateId) && fitsBuild(downloadedUpdate?.manifest, Updates.runtimeVersion)

  useEffect(() => {
    if (!onPhone || !pending) return
    let live = true
    Updates.checkForUpdateAsync()
      .then(runsHere, () => true)
      .then((runs) => live && setReady(runs))
    return () => {
      live = false
    }
  }, [pending, id])

  useEffect(() => {
    if (!onPhone) return
    let asked = Date.now()
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !timeToAsk(asked, Date.now())) return
      const before = asked
      asked = Date.now()
      Updates.checkForUpdateAsync()
        .then((found) => (found.isAvailable ? Updates.fetchUpdateAsync() : null))
        .catch(() => {
          // No connection: the next time the app comes back it asks again.
          asked = before
        })
    })
    return () => sub.remove()
  }, [])

  return pending && ready
}

/** Starts the app again with the new version. Dark while it starts, like the app: Expo's own cover is white. */
export const restartApp = (): Promise<void> =>
  Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: colors.bg, spinner: { color: colors.lime }, fade: true } })
