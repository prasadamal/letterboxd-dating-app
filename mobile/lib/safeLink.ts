/**
 * A link from outside the app that can't be read safely (a broken %-code, or absurdly long) opens the first screen
 * instead of an error. Pure, for tests; used by app/+native-intent.tsx.
 */
export function safeSystemPath(path: string): string {
  if (!path || path.length > 2048) return '/'
  try {
    // expo-router decodes every part, and would throw on a broken one.
    path.split(/[/?&=#]/).forEach((part) => decodeURIComponent(part.replace(/\+/g, ' ')))
    return path
  } catch {
    return '/'
  }
}
