// Shares a view as a picture from the browser, as a real PNG file. expo-sharing can't: on the web it hands the share
// sheet an address, and a picture made here has only a "data:" one, so people were sent a long line of letters.
import type { RefObject } from 'react'
import { Share, type View } from 'react-native'
import { captureRef } from 'react-native-view-shot'
import type { Shared } from './shareImage'

const png = (bytes: Uint8Array<ArrayBuffer>) => new File([bytes], 'twotickets.png', { type: 'image/png' })

// A picture that the browser didn't let us share yet, kept for the next tap on the same card, while it still shows the
// same: `about` says what (a name or a look can change between the two taps).
const waiting = new WeakMap<View, { file: File; about: string }>()

async function picture(view: View): Promise<File> {
  const base64 = await captureRef(view, { format: 'png', quality: 1, result: 'base64' })
  return png(Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0)))
}

export async function shareViewAsImage(ref: RefObject<View | null>, { text, about = '' }: { text: string; title: string; about?: string }): Promise<Shared> {
  const view = ref.current
  // Asked with an empty file first: a browser that can't share pictures gets the text without waiting for one.
  if (view && navigator.canShare?.({ files: [png(new Uint8Array(0))] })) {
    const kept = waiting.get(view)
    const ready = kept?.about === about ? kept.file : undefined
    waiting.delete(view)
    try {
      const file = ready ?? (await picture(view))
      try {
        await navigator.share({ files: [file] })
        return 'image'
      } catch (err) {
        const name = err instanceof Error ? err.name : ''
        // Closed, or one is still open: never open another.
        if (name === 'AbortError' || name === 'InvalidStateError') return 'closed'
        // A share sheet must open within a few seconds of the tap, and a slow phone took longer to draw the picture.
        if (name === 'NotAllowedError' && !ready) {
          waiting.set(view, { file, about })
          return 'again'
        }
        throw err
      }
    } catch {
      // The picture couldn't be made or shared: the text instead.
    }
  }
  await Share.share({ message: text }).catch(() => null)
  return 'text'
}
