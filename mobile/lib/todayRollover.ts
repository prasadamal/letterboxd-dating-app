// Today's ten change at 00:00 UTC (5:30 a.m. in India) for everyone at once. These helpers let the Today
// screen notice the change while it stays open, and never reload over a rating that is still saving.

/** The UTC calendar day of a moment, as YYYY-MM-DD: the key the server's daily films use. */
export function utcDayKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

/** Milliseconds from `now` until the next 00:00 UTC, plus a small margin so the server has moved on too. */
export function msUntilNextUtcDay(now: Date = new Date(), marginMs = 2_000): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  return Math.max(0, next - now.getTime()) + marginMs
}

export type SaveTracker = {
  /** Keeps `work` in the set until it settles, and returns it unchanged. */
  track<T>(work: Promise<T>): Promise<T>
  /** How many saves are still running. */
  pending(): number
  /** Resolves once every save started so far has settled (succeeded or failed); never rejects. */
  settled(): Promise<void>
}

/** Ratings in flight, so a reload (new day, pull to refresh, Retry) waits for them and never brings a just-rated film back. */
export function createSaveTracker(): SaveTracker {
  const running = new Set<Promise<unknown>>()
  return {
    track(work) {
      const entry = work.then(
        () => undefined,
        () => undefined
      )
      running.add(entry)
      entry.then(() => running.delete(entry))
      return work
    },
    pending: () => running.size,
    async settled() {
      while (running.size) await Promise.all([...running])
    }
  }
}

/**
 * Notices the new day for the Today screen: runs `load` when the films on screen are from an earlier day, one run at a time.
 * `day.current` is the day on screen, and `load` sets it once its films are shown. A load that fails (no connection when the
 * films change) leaves it as it was, so the next check tries again. Answers true when the new films are on screen.
 */
export function createNewDayCheck(day: { current: string }, today: () => string = utcDayKey) {
  let running = false
  return async function check(load: () => Promise<boolean>, films: () => number | null): Promise<boolean> {
    const before = day.current
    if (running || !before || before === today()) return false
    const filmsBefore = films()
    running = true
    try {
      if (!(await load())) return false
      if (films() !== filmsBefore) return true
      // This phone's clock is ahead of the server's: same films, so look again on the next check.
      day.current = before
      return false
    } finally {
      running = false
    }
  }
}

/** A short date for the "new ten" note, in the reader's own calendar, e.g. "Mon 21 Dec". */
export function shortDay(date: Date = new Date()): string {
  try {
    return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
  } catch {
    return utcDayKey(date)
  }
}
