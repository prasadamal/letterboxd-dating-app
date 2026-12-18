// The web version's launch screen (#tt-splash in public/index.html) covers the page until the app's first
// screen is drawn underneath it; then it fades out. Called by app/_layout.tsx.
let hidden = false

export function hideWebSplash() {
  if (hidden || typeof document === 'undefined') return
  hidden = true
  const splash = document.getElementById('tt-splash')
  if (!splash) return
  // Two frames: the screen underneath is painted before the launch screen starts to fade.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      splash.classList.add('tt-gone')
      setTimeout(() => splash.remove(), 300)
    })
  )
}
