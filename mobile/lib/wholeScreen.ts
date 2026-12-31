// Only the web version on an iPhone needs this (lib/wholeScreen.web.ts); phone builds always get their whole screen.

/** Points at the bottom of the screen that the browser leaves out of the page's height. */
export const missingHeight = () => 0

/** What the page and the screen measure, for the version line in Settings; empty where nothing can be wrong. */
export const screenNote = () => ''

export function watchMissingHeight(_apply: () => void) {}
