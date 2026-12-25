import type { FilmItem } from './types'

// One search for films, the same on every screen that has a film search box. The server answers with the films
// it has at once; when it is still looking further (`more`), this asks again a little later, so a film nobody has
// searched for before shows up without typing it again.

export type FilmSearchAnswer = { films: FilmItem[]; looking: boolean }
type ServerAnswer = { films?: FilmItem[]; more?: boolean }
type Fetcher = (path: string) => Promise<ServerAnswer>

/** Fewer letters than this is not a search yet. */
export const MIN_SEARCH = 2
/** Wait for a pause in typing, then ask; and when to ask again while the server is still looking. */
export const TYPING_PAUSE_MS = 300
export const ASK_AGAIN_MS = [2500, 5000]

/**
 * Searches for `query` after a pause in typing. `onAnswer` can be called more than once: the stored films first,
 * then again with what was found since. Returns a function that stops it (typing on, leaving the screen); nothing
 * is called after that.
 */
export function searchFilms(
  fetcher: Fetcher,
  query: string,
  onAnswer: (answer: FilmSearchAnswer) => void,
  onError: (error: unknown) => void
): () => void {
  const q = query.trim()
  let live = q.length >= MIN_SEARCH
  let timer: ReturnType<typeof setTimeout> | undefined
  let last: FilmItem[] | null = null

  async function ask(again: number) {
    try {
      const data = await fetcher(`/movies/search?q=${encodeURIComponent(q)}`)
      if (!live) return
      last = data.films || []
      const wait = data.more ? ASK_AGAIN_MS[again] : undefined
      onAnswer({ films: last, looking: wait !== undefined })
      if (wait !== undefined) timer = setTimeout(() => ask(again + 1), wait)
    } catch (error) {
      if (!live) return
      // The first answer stays on screen when only the second look failed.
      if (last) onAnswer({ films: last, looking: false })
      else onError(error)
    }
  }

  if (live) timer = setTimeout(() => ask(0), TYPING_PAUSE_MS)
  return () => {
    live = false
    clearTimeout(timer)
  }
}

/**
 * The second answer over the first: films already on screen keep their place (and the rating just given), new
 * ones go below, so nothing jumps under someone's finger.
 */
export function mergeAnswers(shown: FilmItem[], next: FilmItem[]): FilmItem[] {
  if (!shown.length) return next
  const ids = new Set(shown.map((f) => f.id))
  return [...shown, ...next.filter((f) => !ids.has(f.id))]
}
