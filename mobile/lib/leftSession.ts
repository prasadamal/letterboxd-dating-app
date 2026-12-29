// Someone signs out without a connection: the phone forgets the account at once, but the server doesn't know, and would go
// on sending this phone the account's notifications for whoever holds it next. So what ends the session there is kept, in
// the phone's key store, until the server has been told. In a browser nothing is kept: its address for notifications ends
// by itself at the sign-out (lib/webPush.web.ts).
import { endLeftSession, type LeftSession } from './api'
import { secureStorage } from './session'

const KEY = 'twotickets_left_session'

export async function keepLeftSession(left: LeftSession): Promise<void> {
  await secureStorage.setItem(KEY, JSON.stringify(left))
}

let finishing: Promise<void> | null = null

/** Tells the server about a sign-out it never heard of. For an app that opens signed out; never throws. */
export function finishLeftSession(): Promise<void> {
  finishing ??= (async () => {
    try {
      const left = JSON.parse((await secureStorage.getItem(KEY)) ?? 'null') as LeftSession | null
      if (!left || (await endLeftSession(left, keepLeftSession))) await secureStorage.removeItem(KEY)
    } catch {
      // Still no connection: the next start tries again.
    }
  })().finally(() => {
    finishing = null
  })
  return finishing
}

/**
 * Someone signs in: registering this phone for them takes it away from the account before, so there is nothing left to tell.
 * Waits for a farewell under way: arriving after the registration, it would end the notifications of the same person
 * signing in again.
 */
export async function forgetLeftSession(): Promise<void> {
  await finishing
  await secureStorage.removeItem(KEY).catch(() => undefined)
}
