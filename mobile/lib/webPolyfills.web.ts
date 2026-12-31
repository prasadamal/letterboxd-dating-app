// The web version (ariyoo.app/twotickets) runs the same screens as the phone app. Two React Native APIs do
// nothing in a browser, so they get browser versions here, loaded once by app/_layout.tsx (and the iPhone
// keyboard gets the phone app's behaviour, see fitAboveKeyboard, and the app the whole screen, see lib/wholeScreen.web.ts):
// - Alert.alert: react-native-web ignores it, so "Delete account?" and every error message would vanish.
//   lib/webDialog.ts draws them.
// - Share.share: uses the browser's share sheet where there is one (Safari on iPhone), otherwise copies
//   the text so it can be pasted.
import { Alert, Share } from 'react-native'
import { appleBrowser } from './appleBrowser'
import { copyText } from './ownBrowser'
import { showDialog, type DialogButton } from './webDialog'
import { missingHeight, watchMissingHeight } from './wholeScreen'

function webAlert(title: string, message?: string, buttons?: DialogButton[]) {
  const shown = buttons?.length ? buttons : [{ text: 'OK' }]
  void showDialog(title, message, shown).then((which) => shown[which]?.onPress?.())
}

type ShareContent = { message?: string; url?: string; title?: string }

async function webShare(content: ShareContent) {
  const text = content.message || ''
  const url = content.url && !text.includes(content.url) ? content.url : undefined
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: content.title, text, ...(url ? { url } : {}) })
      return { action: Share.sharedAction }
    } catch (err) {
      // The member closed the share sheet.
      if (err instanceof Error && err.name === 'AbortError') return { action: Share.dismissedAction }
    }
  }
  const all = [text, url].filter(Boolean).join(' ')
  if (await copyText(all)) webAlert('Copied', 'Paste it into a message to share it.')
  else window.prompt('Copy this to share it:', all)
  return { action: Share.sharedAction }
}

// iPhone and iPad: the keyboard covers the bottom of the page instead of making it shorter, and Safari slides
// the whole app up to show the text box, pushing the screen's header out of sight (and sometimes leaving the
// app slid up after the keyboard closes). While someone types, the app is made as tall as the part of the
// screen above the keyboard, so a chat's header stays and its text box sits on the keyboard, as in the phone
// app. Android does this itself (interactive-widget=resizes-content in index.html).
function fitAboveKeyboard() {
  const viewport = window.visualViewport
  if (!viewport || !appleBrowser()) return
  const root = document.documentElement
  let frame = 0
  const update = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const field = document.activeElement
      const typing = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || (field instanceof HTMLElement && field.isContentEditable)
      const keyboard = window.innerHeight - viewport.height
      // Without a keyboard: the page's own height, or the whole screen where iOS leaves a strip out (lib/wholeScreen.web.ts).
      const whole = missingHeight() ? `${window.innerHeight + missingHeight()}px` : ''
      if (typing && keyboard > 120) {
        const height = `${Math.round(viewport.height)}px`
        if (root.style.height !== height) root.style.height = height
        if (window.scrollY || viewport.offsetTop) window.scrollTo(0, 0)
      } else if (root.style.height !== whole) {
        root.style.height = whole
        window.scrollTo(0, 0)
      } else if (window.scrollY) {
        // Keyboard gone but the app left slid up: put it back.
        window.scrollTo(0, 0)
      }
    })
  }
  watchMissingHeight(() => {
    // Panels and questions are placed in the window, which is the short one; this places them in the app's full height.
    document.body.style.transform = missingHeight() ? 'translateZ(0)' : ''
    root.style.height = missingHeight() ? `${window.innerHeight + missingHeight()}px` : ''
    // Screens that work out a size from the height (Today's poster) ask again.
    viewport.dispatchEvent(new Event('resize'))
  })
  viewport.addEventListener('resize', update)
  viewport.addEventListener('scroll', update)
  window.addEventListener('focusout', () => setTimeout(update, 60))
}

let installed = false

export function installWebPolyfills() {
  if (installed || typeof window === 'undefined') return
  installed = true
  ;(Alert as unknown as { alert: typeof webAlert }).alert = webAlert
  ;(Share as unknown as { share: typeof webShare }).share = webShare
  fitAboveKeyboard()
}
