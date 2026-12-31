// Only the web version on an iPhone needs this (lib/wholeScreen.web.ts); phone builds always get their whole screen.

/** The height the app takes up, in points, where the browser's own word for it can't be trusted; 0 everywhere else. */
export const wholeHeight = () => 0

/** What the page and the screen measure, for the version line in Settings; empty where nothing can be wrong. */
export const screenNote = () => ''

export function watchWholeHeight(_apply: () => void) {}
