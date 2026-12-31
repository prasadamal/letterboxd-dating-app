// iPhone, opened from the Home Screen: the page lies behind the clock, from the very top of the screen, but iOS gives it
// a height without the clock's strip (812 points on a screen of 874). The app ended that much too early: the menu bar
// stood too high, posters were smaller, and the last button of a full page was cut off. Here the app gets the height that
// is really there. Several reports to Apple describe it (WebKit bugs 313800 and 301994); there is no switch for it.
import { appleBrowser } from './appleBrowser'
import { missingBelow } from './screenSize'

let missing = 0
let measured = ''

export const missingHeight = () => missing
export const screenNote = () => measured

/** In points: how tall the browser says a full screen is (100vh), and how far the page lies behind the clock. */
function measure() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);box-sizing:content-box'
  document.body.append(probe)
  const clock = parseFloat(getComputedStyle(probe).paddingTop) || 0
  const fullHeight = Math.round(probe.getBoundingClientRect().height - clock)
  probe.remove()
  return { clock, fullHeight }
}

/** Finds out what is missing, now and after every turn of the phone, and tells `apply` when that changes. */
export function watchMissingHeight(apply: () => void) {
  const fromHomeScreen = (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (!appleBrowser() || !fromHomeScreen) return
  let width = 0
  const look = () => {
    // An open keyboard can make the page shorter too: that is not the strip at the bottom.
    const field = document.activeElement
    const typing = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    if (typing && width === window.innerWidth) return
    width = window.innerWidth
    const { clock, fullHeight } = measure()
    const page = { width, height: window.innerHeight, fullHeight, clock, screenWidth: window.screen.width, screenHeight: window.screen.height }
    const now = missingBelow(page)
    measured = `Screen ${page.screenWidth} × ${page.screenHeight}, page ${page.height} + ${now}, full ${fullHeight}, clock ${clock}`
    if (now === missing) return
    missing = now
    apply()
  }
  look()
  window.addEventListener('resize', look)
  // iOS settles the new sizes a moment after a turn, and after coming back to the app.
  window.addEventListener('orientationchange', () => setTimeout(look, 300))
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && setTimeout(look, 300))
}
