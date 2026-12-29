/** Cards of the web version that someone put away with "Not now" stay away. Phones don't show them. */
export function cardPutAway(key: string): boolean {
  try {
    return globalThis.localStorage?.getItem(key) === '1'
  } catch {
    return false
  }
}
export function putCardAway(key: string) {
  try {
    globalThis.localStorage?.setItem(key, '1')
  } catch {
    // Storage is off: it shows again next time.
  }
}
