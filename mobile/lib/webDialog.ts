// The phone's small questions ("Delete account?", "Block Asha?") in the web version. Browsers' own boxes can't name their
// buttons and ask about one thing at a time, so a chat's menu came as one question after another. These look like the app,
// show every choice at once, and stay above everything, also an open panel. Plain page elements: they work on any screen.
import { colors } from './theme'

export type DialogButton = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: (value?: string) => void }

const FONT = 'Inter_400Regular, -apple-system, system-ui, "Segoe UI", Roboto, sans-serif'
const HEADING = 'SpaceGrotesk_700Bold, -apple-system, system-ui, "Segoe UI", Roboto, sans-serif'

function make<K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.style.cssText = css
  if (text != null) element.textContent = text
  return element
}

/** One question at a time: the next waits until this one is answered. */
let before: Promise<void> = Promise.resolve()

/** Shows it; resolves with the number of the button, or -1 when it was put away without one. */
export function showDialog(title: string, message: string | undefined, buttons: DialogButton[]): Promise<number> {
  const answer = before.then(() => draw(title, message, buttons))
  before = answer.then(() => undefined, () => undefined)
  return answer
}

let counter = 0

function draw(title: string, message: string | undefined, buttons: DialogButton[]): Promise<number> {
  return new Promise((resolve) => {
    const id = `twotickets-dialog-${++counter}`
    const from = document.activeElement as HTMLElement | null
    const cover = make('div', 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.6);opacity:0;transition:opacity .14s ease-out')
    const card = make('div', `box-sizing:border-box;width:100%;max-width:360px;max-height:100%;overflow:auto;border-radius:24px;padding:22px 22px 14px;background:${colors.card};border:1px solid ${colors.borderStrong};color:${colors.text};font-family:${FONT};box-shadow:0 18px 50px rgba(0,0,0,.5)`)
    card.setAttribute('role', 'alertdialog')
    card.setAttribute('aria-modal', 'true')
    card.setAttribute('aria-labelledby', `${id}-title`)
    const heading = make('h2', `margin:0 0 8px;font:700 19px/1.3 ${HEADING}`, title)
    heading.id = `${id}-title`
    card.append(heading)
    if (message) {
      const body = make('p', `margin:0 0 6px;font-size:15px;line-height:1.5;white-space:pre-wrap;color:${colors.soft}`, message)
      body.id = `${id}-text`
      card.setAttribute('aria-describedby', body.id)
      card.append(body)
    }
    // Two short answers beside each other; more, or longer ones, below each other.
    const stacked = buttons.length > 2 || buttons.some((b) => (b.text ?? '').length > 16)
    const row = make('div', `display:flex;gap:8px;margin-top:14px;${stacked ? 'flex-direction:column' : 'justify-content:flex-end'}`)
    const elements = buttons.map((button, i) => {
      const look =
        button.style === 'cancel' ? `background:transparent;color:${colors.soft}`
        : button.style === 'destructive' ? `background:rgba(255,107,129,.16);color:${colors.red}`
        : `background:${colors.cardHigh};color:${colors.text}`
      const element = make('button', `min-height:46px;padding:10px 18px;border:0;border-radius:999px;cursor:pointer;font:600 15px/1.3 SpaceGrotesk_600SemiBold,${FONT};${look}`, button.text ?? 'OK')
      element.type = 'button'
      element.addEventListener('click', () => close(i))
      return element
    })
    row.append(...elements)
    card.append(row)
    cover.append(card)

    let closed = false
    function close(which: number) {
      if (closed) return
      closed = true
      document.removeEventListener('keydown', onKey, true)
      cover.remove()
      if (from?.isConnected) from.focus?.({ preventScroll: true })
      resolve(which)
    }
    // Beside the box, or Escape: as on a phone, that is "Cancel", or nothing when there is no such button.
    const away = () => close(buttons.findIndex((b) => b.style === 'cancel'))
    function onKey(event: KeyboardEvent) {
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        away()
      } else if (event.key === 'Tab') {
        // The keyboard stays inside the question.
        event.preventDefault()
        const at = elements.indexOf(document.activeElement as HTMLButtonElement)
        elements[(at + (event.shiftKey ? elements.length - 1 : 1)) % elements.length]?.focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    cover.addEventListener('click', (event) => {
      if (event.target === cover) away()
    })
    document.body.append(cover)
    requestAnimationFrame(() => (cover.style.opacity = '1'))
    // Never on the button that deletes something.
    ;(elements.find((_, i) => buttons[i].style === 'cancel') ?? elements[elements.length - 1])?.focus({ preventScroll: true })
  })
}
