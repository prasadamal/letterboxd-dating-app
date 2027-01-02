// A poster's address at our server ends in the width of the picture (&w=500, see server/lib/films/omdbPosters.js). Each
// place asks for the one that is sharp there and no bigger: a small one in a list comes quickly, the card of the day is
// as sharp as the phone's screen.
const WIDTHS = [185, 342, 500, 780]
const OURS = /(\/posters\/[a-z]+\d+\.jpg\?s=[\w-]+(?:&v=\d+)?&w=)\d+$/
/** A picture a tenth smaller than its place still looks sharp. */
const ENOUGH = 0.9

/** `width` in points, `ratio` the screen's pixels per point. Any other address (Wikimedia's) stays as it is. */
export function posterAt(address: string, width: number, ratio: number) {
  const needed = width * ratio * ENOUGH
  return address.replace(OURS, `$1${WIDTHS.find((one) => one >= needed) ?? WIDTHS[WIDTHS.length - 1]}`)
}
