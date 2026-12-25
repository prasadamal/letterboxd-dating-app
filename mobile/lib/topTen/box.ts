// Where the Top 10 game lies on a phone: a small file of the app's own, so a list made with twenty taps is still there
// after Android has closed the app. (In a browser: box.web.ts.)
import { File, Paths } from 'expo-file-system'

const file = (key: string) => new File(Paths.document, `${key}.json`)

export function box() {
  return {
    getItem: (key: string): string | null => (file(key).exists ? file(key).textSync() : null),
    setItem: (key: string, text: string): void => file(key).write(text),
    removeItem: (key: string): void => {
      if (file(key).exists) file(key).delete()
    }
  }
}
