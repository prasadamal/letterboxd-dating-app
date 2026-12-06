// Chats must never mistake a failed request for "no matches". The empty state is shown only after
// the server actually answered with an empty inbox; on failure the last good inbox stays on screen.
export type InboxView<T> = { items: T[] | null; failed: boolean }

export function nextInbox<T>(prev: InboxView<T>, result: { ok: true; items: T[] } | { ok: false }): InboxView<T> {
  if (result.ok) return { items: result.items, failed: false }
  return { items: prev.items, failed: true }
}

/** True only when the server confirmed there is nothing: no chats, no likes, and no failed request. */
export function showEmptyInbox(view: InboxView<unknown>, likesCount: number, likesFailed: boolean) {
  return !view.failed && !likesFailed && view.items !== null && view.items.length === 0 && !likesCount
}

/**
 * "Who likes you" is refused while dates aren't open (DATING_LOCKED) or are switched off (DATING_OFF).
 * That is an answer, not a failure: nobody can like you yet, so Chats must not wait on it.
 */
export function likesClosed(code?: string) {
  return code === 'DATING_LOCKED' || code === 'DATING_OFF'
}

/** What Chats shows under the list: an error with Retry, the empty state, or nothing (loading or has content). */
export function inboxNotice(view: InboxView<unknown>, likesCount: number, likesFailed: boolean): 'error' | 'empty' | null {
  if (view.failed) return 'error'
  if (view.items === null || view.items.length > 0 || likesCount > 0) return null
  return likesFailed ? 'error' : 'empty'
}
