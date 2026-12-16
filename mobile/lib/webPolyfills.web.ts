// The web version (ariyoo.app/twotickets) runs the same screens as the phone app. Two React Native APIs do
// nothing in a browser, so they get browser versions here, loaded once by app/_layout.tsx:
// - Alert.alert: react-native-web ignores it, so "Delete account?" and every error message would vanish.
//   Browsers' own dialogs stand in: an OK message, or OK/Cancel for a question.
// - Share.share: uses the browser's share sheet where there is one (Safari on iPhone), otherwise copies
//   the text so it can be pasted.
import { Alert, Share } from 'react-native'

type AlertButton = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: (value?: string) => void }

function webAlert(title: string, message?: string, buttons?: AlertButton[]) {
  const text = [title, message].filter(Boolean).join('\n\n')
  const list = buttons && buttons.length ? buttons : [{ text: 'OK' }]
  const cancel = list.find((b) => b.style === 'cancel')
  const actions = list.filter((b) => b !== cancel)
  // Let the tap that opened this finish drawing before the browser dialog freezes the page.
  setTimeout(() => {
    if (!cancel && actions.length <= 1) {
      window.alert(text)
      actions[0]?.onPress?.()
      return
    }
    // One question per action: "Delete account? OK / Cancel". With several actions (rare), each is offered
    // in turn and the first one confirmed runs.
    for (const action of actions) {
      if (window.confirm(action.text ? `${text}\n\nOK: ${action.text}` : text)) {
        action.onPress?.()
        return
      }
    }
    cancel?.onPress?.()
  }, 0)
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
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
  if (await copy(all)) window.alert('Copied. Paste it into a message to share.')
  else window.prompt('Copy this to share it:', all)
  return { action: Share.sharedAction }
}

let installed = false

export function installWebPolyfills() {
  if (installed || typeof window === 'undefined') return
  installed = true
  ;(Alert as unknown as { alert: typeof webAlert }).alert = webAlert
  ;(Share as unknown as { share: typeof webShare }).share = webShare
}
