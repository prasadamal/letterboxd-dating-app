import { File, Paths } from 'expo-file-system'

/**
 * Removes the copy the file picker made for the app, once it has been read. A Letterboxd export holds more than the app
 * takes from it (reviews, comments, the member's profile), and the phone kept the copy until it happened to clear its cache.
 * Only ever a file in the app's own cache: the member's own file stays where it is.
 */
export function forgetPickedCopy(uri: string) {
  try {
    if (!uri.startsWith(Paths.cache.uri)) return
    const copy = new File(uri)
    if (copy.exists) copy.delete()
  } catch {
    // The phone clears its cache by itself later on.
  }
}
