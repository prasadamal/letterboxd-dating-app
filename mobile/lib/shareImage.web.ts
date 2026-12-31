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

// The picture is drawn from a hidden copy of the page, and what slid in here slides in again there: Safari then
// measured every line at another moment of the slide, and the picture came out squeezed. The library stops only what
// is inside the view, so everything around it is told to take no time. (A length, not "none": that would play the
// slide once more on the screen afterwards.)
function atRest(view: View): () => void {
  const moving: { style: CSSStyleDeclaration; before: string }[] = []
  for (let around = (view as unknown as HTMLElement).parentElement; around; around = around.parentElement) {
    if (getComputedStyle(around).animationName === 'none') continue
    moving.push({ style: around.style, before: around.style.animationDuration })
    around.style.animationDuration = '0s'
  }
  return () => moving.forEach(({ style, before }) => { style.animationDuration = before })
}

// On the page an image is a box with the image as its background, and an <img> nobody sees over it. The library shrinks a
// background to the box's own few points and enlarges that again for the sharp picture, so TwoTickets' mark came out blurred.
// An <img> it draws from the whole file: while the picture is made, that one is shown. It would stretch an image that its
// box cuts, so only one of the box's own shape changes places.
function wholeImages(view: View): () => void {
  const changed: { box: HTMLElement; image: HTMLImageElement; before: { opacity: string; zIndex: string; visibility: string } }[] = []
  for (const image of (view as unknown as HTMLElement).querySelectorAll('img')) {
    const box = image.previousElementSibling
    if (!(box instanceof HTMLElement) || !image.naturalHeight || !box.offsetHeight || getComputedStyle(box).backgroundImage === 'none') continue
    if (Math.abs((image.naturalWidth / image.naturalHeight) * (box.offsetHeight / box.offsetWidth) - 1) > 0.02) continue
    changed.push({ box, image, before: { opacity: image.style.opacity, zIndex: image.style.zIndex, visibility: box.style.visibility } })
    Object.assign(image.style, { opacity: '1', zIndex: '0' })
    box.style.visibility = 'hidden'
  }
  return () => changed.forEach(({ box, image, before }) => {
    Object.assign(image.style, { opacity: before.opacity, zIndex: before.zIndex })
    box.style.visibility = before.visibility
  })
}

async function picture(view: View): Promise<File> {
  const undo = [atRest(view)]
  try {
    undo.push(wholeImages(view))
    const base64 = await captureRef(view, { format: 'png', quality: 1, result: 'base64' })
    return png(Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0)))
  } finally {
    undo.forEach((asBefore) => asBefore())
  }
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
