import { forgetDraft } from './filmListDraft'
import { forgetGoogleAccount } from './googleAuth'
import { forgetLastImport } from './lastImport'
import { clearRegisteredPushToken } from './push'
import { forgetGame } from './topTen/keep'

/**
 * What an account leaves on the phone besides its sign-in: the films of its last Letterboxd import, a game or a film list in
 * progress, Google's choice of account and the note of this phone's address for notifications. It goes when the person signs out, and
 * also when the server ends the sign-in (a new password, a month away, an account deleted on another phone), which used to
 * leave it all behind. Never fails: signing out must not depend on it.
 */
export async function forgetAccountOnPhone(): Promise<void> {
  forgetLastImport()
  forgetGame()
  forgetDraft()
  await clearRegisteredPushToken().catch(() => undefined)
  await forgetGoogleAccount().catch(() => undefined)
}
