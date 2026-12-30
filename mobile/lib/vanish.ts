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

/** Fewer films in hand than this, and the next batch is asked for, so a rated pick is replaced at once. */
export const SPARE_LOW = 3

type Pick = { id: number; myRating?: string | null }

/**
 * Explore's picks: the films shown, those waiting to join at the bottom, those fading out, and those answered since
 * Explore opened. An answer can still be on its way when the server is asked for more films, and would then come back
 * as if it had never been given: `answered` keeps such a film out.
 */
export type PicksState<T extends Pick> = { list: T[]; spare: T[]; leaving: number[]; answered: number[] }
export type PicksEvent<T extends Pick> =
  | { type: 'loaded'; films: T[] }
  | { type: 'refilled'; films: T[] }
  /** `leaves`: with Vanish on it fades out, until `left` takes it off the list. */
  | { type: 'rated'; id: number; rating: T['myRating']; leaves: boolean }
  | { type: 'left'; id: number }
  /** Undone, or not saved: the film is where it was, with the answer it had before. A `place` below 0: other films are
   *  shown by now, so it only counts as unanswered again. */
  | { type: 'back'; film: T; place: number; rating: T['myRating'] }

export const noPicks = <T extends Pick>(): PicksState<T> => ({ list: [], spare: [], leaving: [], answered: [] })

const without = (ids: number[], id: number) => ids.filter((other) => other !== id)

/** Films of a batch that are in none of the lists given, once each. */
export function freshOnes<T extends { id: number }>(batch: T[], ...have: { id: number }[][]): T[] {
  const taken = new Set(have.flat().map((f) => f.id))
  return batch.filter((f) => !taken.has(f.id) && taken.add(f.id))
}

export function picksReducer<T extends Pick>(state: PicksState<T>, event: PicksEvent<T>): PicksState<T> {
  const { list, spare, leaving, answered } = state
  const gone = answered.map((id) => ({ id }))
  switch (event.type) {
    case 'loaded':
      return { list: freshOnes(event.films, gone), spare: [], leaving: [], answered }
    case 'refilled':
      return { ...state, spare: [...spare, ...freshOnes(event.films, list, spare, gone)] }
    case 'rated':
      return {
        list: list.map((f) => (f.id === event.id ? { ...f, myRating: event.rating } : f)),
        spare,
        leaving: event.leaves ? [...without(leaving, event.id), event.id] : leaving,
        answered: [...without(answered, event.id), event.id]
      }
    case 'left': {
      // Undone, not saved or replaced by other films while it was fading: then it stays.
      if (!leaving.includes(event.id)) return state
      const [joining, ...waiting] = spare
      const kept = list.filter((f) => f.id !== event.id)
      return { ...state, list: joining ? [...kept, joining] : kept, spare: waiting, leaving: without(leaving, event.id) }
    }
    case 'back': {
      const film = { ...event.film, myRating: event.rating }
      const here = list.some((f) => f.id === film.id)
      const back = here ? list.map((f) => (f.id === film.id ? film : f)) : event.place < 0 ? list : [...list.slice(0, event.place), film, ...list.slice(event.place)]
      return { list: back, spare: spare.filter((f) => f.id !== film.id), leaving: without(leaving, film.id), answered: without(answered, film.id) }
    }
  }
}
