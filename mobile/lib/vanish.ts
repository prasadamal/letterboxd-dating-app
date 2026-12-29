import { secureStorage } from './session'

// Vanish mode in Explore: a film you rate leaves the list and a new one joins at the bottom. On unless the
// person switches it off; remembered on this device.
const KEY = 'twotickets_explore_vanish'

export async function vanishOn(): Promise<boolean> {
  try {
    return (await secureStorage.getItem(KEY)) !== '0'
  } catch {
    return true
  }
}

export function rememberVanish(on: boolean): void {
  secureStorage.setItem(KEY, on ? '1' : '0').catch(() => {
    // Not remembered: it starts on again next time, nothing else changes.
  })
}

/** Films from a fresh batch that aren't already in the list or waiting to join it. Pure, for tests. */
export function freshOnes<T extends { id: number }>(batch: T[], ...have: T[][]): T[] {
  const taken = new Set(have.flat().map((f) => f.id))
  return batch.filter((f) => !taken.has(f.id))
}
