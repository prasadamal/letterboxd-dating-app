import { secureStorage } from './session'

// Set when a new account is created at sign-up and cleared when its top four are saved, so an app closed
// in between comes back to the top four (app/index.tsx) instead of skipping it.
const KEY = 'twotickets_top_four_pending'

export const markTopFourPending = (userId: string) => secureStorage.setItem(KEY, userId)
export const clearTopFourPending = () => secureStorage.removeItem(KEY)
export async function topFourPendingFor(userId: string) {
  return (await secureStorage.getItem(KEY)) === userId
}
