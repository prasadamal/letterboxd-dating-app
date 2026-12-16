/** Client projection of the server's hello gate. The API remains authoritative. */
export type ChatAccess = 'loading' | 'intro' | 'waiting' | 'open' | 'closed'

export type ChatGate = {
  chatUnlocked?: boolean
  introPending?: boolean
  waitingOnPeer?: boolean
}

export function chatAccess(gate: ChatGate): ChatAccess {
  if (gate.chatUnlocked) return 'open'
  if (gate.waitingOnPeer) return 'waiting'
  if (gate.introPending) return 'intro'
  // A locked gate without permission to introduce is not permission to send.
  return 'waiting'
}

export function canSendChat(access: ChatAccess) {
  return access === 'intro' || access === 'open'
}

/**
 * Where a poll starts. A message's time is set when the server starts saving it, so one that finishes
 * saving a moment later can carry an earlier time than a message already seen. Polls ask from a few
 * seconds before the newest message seen; the overlap comes back again and is merged by id.
 */
export const POLL_OVERLAP_MS = 5_000
export function pollSince(lastSeen: string | null, overlapMs = POLL_OVERLAP_MS): string | null {
  if (!lastSeen) return null
  const at = Date.parse(lastSeen)
  return Number.isFinite(at) ? new Date(at - overlapMs).toISOString() : lastSeen
}

type Timed = { id: number | string; created_at: string }

/** Older pages ("Show earlier") in front of the latest page: oldest first, each message once. */
export function withEarlier<T extends Timed>(earlier: T[], latest: T[]): T[] {
  const seen = new Set(latest.map((m) => String(m.id)))
  return [...earlier.filter((m) => !seen.has(String(m.id))), ...latest].sort((a, b) => a.created_at.localeCompare(b.created_at))
}

/**
 * When the latest page is fetched again after a new message, its oldest messages move out of it. If older
 * pages were loaded with "Show earlier", those messages belong in front of the new latest page, or the
 * conversation shows a gap. Returns the messages of the previous latest page that the new one left out.
 */
export function slidOut<T extends Timed>(previousLatest: T[], nextLatest: T[]): T[] {
  if (!nextLatest.length) return []
  const first = nextLatest[0].created_at
  const kept = new Set(nextLatest.map((m) => String(m.id)))
  return previousLatest.filter((m) => !kept.has(String(m.id)) && m.created_at <= first)
}
