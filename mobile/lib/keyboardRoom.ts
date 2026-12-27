/**
 * How much of a page or window the keyboard covers, in the page's own measure: `bottom` is where the page ends without
 * a keyboard, `keyboardTop` where the keyboard begins on the screen, and `offset` how far down the screen the page
 * itself begins (its header; 0 for a window of its own). The same sum as React Native's KeyboardAvoidingView.
 */
export const roomForKeyboard = (bottom: number, keyboardTop: number, offset: number): number => Math.max(0, bottom - (keyboardTop - offset))
