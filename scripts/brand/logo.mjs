// The TwoTickets mark: two overlapping cinema tickets (two people coming together), drawn as plain SVG so the
// app icon, splash, favicon, web header and store graphics all come from one source. Colours: mobile/lib/theme.ts.
export const BRAND = { midnight: '#17151D', coral: '#FF715B', cream: '#F7EBDD', lilac: '#AC9BEE' }

const W = 300
const H = 176
const R = 24 // corner radius
const N = 24 // side notch radius

// One ticket centred on 0,0: rounded corners and a half-circle bite out of each short side.
export const ticketPath = [
  `M ${-W / 2 + R} ${-H / 2}`,
  `H ${W / 2 - R}`,
  `A ${R} ${R} 0 0 1 ${W / 2} ${-H / 2 + R}`,
  `V ${-N}`,
  `A ${N} ${N} 0 0 0 ${W / 2} ${N}`,
  `V ${H / 2 - R}`,
  `A ${R} ${R} 0 0 1 ${W / 2 - R} ${H / 2}`,
  `H ${-W / 2 + R}`,
  `A ${R} ${R} 0 0 1 ${-W / 2} ${H / 2 - R}`,
  `V ${N}`,
  `A ${N} ${N} 0 0 0 ${-W / 2} ${-N}`,
  `V ${-H / 2 + R}`,
  `A ${R} ${R} 0 0 1 ${-W / 2 + R} ${-H / 2}`,
  'Z'
].join(' ')

const BACK = 'translate(214 222) rotate(-13)'
const FRONT = 'translate(298 292) rotate(9)'

// The perforation that separates a ticket's stub: a row of round dots.
const perforation = (x, colour) =>
  `<line x1="${x}" y1="${-H / 2 + 26}" x2="${x}" y2="${H / 2 - 26}" stroke="${colour}" stroke-width="11" stroke-linecap="round" stroke-dasharray="0 21"/>`

/**
 * The mark in a 512 x 512 box.
 * back/front: ticket colours; holes: perforation colour (use the background colour, or 'cut' to punch real holes).
 * A transparent gap always separates the two tickets, so the mark works on any background.
 */
export function markSvgBody({ back = BRAND.lilac, front = BRAND.coral, holes = 'cut', id = 'tt' } = {}) {
  const cut = holes === 'cut'
  return `
  <defs>
    <mask id="${id}-gap" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
      <rect width="512" height="512" fill="#fff"/>
      <path d="${ticketPath}" transform="${FRONT}" fill="#000" stroke="#000" stroke-width="30" stroke-linejoin="round"/>
      ${cut ? `<g transform="${BACK}">${perforation(-W * 0.24, '#000')}</g>` : ''}
    </mask>
    ${cut ? `<mask id="${id}-front" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
      <rect width="512" height="512" fill="#fff"/>
      <g transform="${FRONT}">${perforation(W * 0.24, '#000')}</g>
    </mask>` : ''}
  </defs>
  <g mask="url(#${id}-gap)">
    <path d="${ticketPath}" transform="${BACK}" fill="${back}"/>
    ${cut ? '' : `<g transform="${BACK}">${perforation(-W * 0.24, holes)}</g>`}
  </g>
  <g ${cut ? `mask="url(#${id}-front)"` : ''}>
    <path d="${ticketPath}" transform="${FRONT}" fill="${front}"/>
    ${cut ? '' : `<g transform="${FRONT}">${perforation(W * 0.24, holes)}</g>`}
  </g>`
}

export function markSvg(options = {}) {
  const { size = 512, background } = options
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${
    background ? `<rect width="512" height="512" fill="${background}"/>` : ''
  }${markSvgBody(options)}</svg>`
}
