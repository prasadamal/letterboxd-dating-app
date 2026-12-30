/** How large a profile photo is sent: sharp across the whole width of a phone, about 200 KB. */
export const PHOTO_SIDE = 1080

/** The largest square in the middle of a picture, and the size to draw it at: never larger than it is, or than `longest`. */
export function middleSquare(width: number, height: number, longest: number) {
  const side = Math.min(width, height)
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), side, size: Math.max(1, Math.min(side, longest)) }
}
