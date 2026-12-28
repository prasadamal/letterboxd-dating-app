import { requireOptionalNativeModule } from 'expo'

// "Restart" (components/NewVersionLine.tsx) starts the app's code again inside the running app, and the phone then hands
// over the link that opened the app once more. It was opened already. A new link comes later, when the app is running.
const updates = requireOptionalNativeModule<{ initialContext?: { restartCount?: number } }>('ExpoUpdates')
let restarted = (updates?.initialContext?.restartCount ?? 0) > 0
if (restarted) setTimeout(() => { restarted = false }, 10_000)

/** True for the first link after a restart inside the app: open the start page instead. */
export const linkWasOpened = () => restarted
