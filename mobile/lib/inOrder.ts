const last = new Map<string, Promise<unknown>>()

/**
 * Work for the same `key` runs one after another, in the order it was asked for: a quick second answer to a film can't
 * reach the server before the first, which would then be the one that stays. Pure, for tests.
 */
export function inOrder<T>(key: string, work: () => Promise<T>): Promise<T> {
  const next = (last.get(key) ?? Promise.resolve()).then(work, work)
  last.set(key, next)
  const done = () => { if (last.get(key) === next) last.delete(key) }
  next.then(done, done)
  return next
}
