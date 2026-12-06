// Numbers that only mean something once there's enough behind them.

/**
 * A taste match % is shown only when there's something to go on. With no films rated in common, no
 * shared picks and no taste profile to compare, the server's score is just its 50% starting point
 * (`scored: false`), so the app says "too early" instead. Older servers don't send it: shown as before.
 */
export function scoreKnown(p: { scored?: boolean | null } | null | undefined) {
  return p?.scored !== false
}

/** Below this many ratings a film's "% liked" is noise (one vote reads as 100%), so the count is shown instead. */
export const MIN_CROWD_VOTES = 5

export type CrowdLine = { kind: 'percent'; percent: number } | { kind: 'few'; votes: number } | { kind: 'none' } | null

/** What a film row says about how others rated it: a percentage, "3 ratings so far", "be the first", or nothing. */
export function crowdLine(votes: number | null | undefined, likedPercent: number | null | undefined): CrowdLine {
  if (votes == null) return null
  if (votes <= 0) return { kind: 'none' }
  if (votes < MIN_CROWD_VOTES || likedPercent == null) return { kind: 'few', votes }
  return { kind: 'percent', percent: Math.max(0, Math.min(100, Math.round(likedPercent))) }
}
