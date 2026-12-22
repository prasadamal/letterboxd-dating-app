import { ApiError } from './api'

/**
 * A shared link that didn't open: is the link itself no good (the server answered that there's nothing there),
 * or did the page just fail to load? The first page a friend ever sees must not blame their link for a slow
 * server or a lost connection.
 */
export function linkIsBad(err: unknown): boolean {
  return err instanceof ApiError && [400, 404, 410].includes(err.status)
}
