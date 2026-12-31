// "TT" and eight letters or digits; codes from before the new name begin with REEL (server/lib/friendCode.js).
const CODE = /\b(?:TT[A-Z0-9]{8}|REEL[A-Z0-9]{2,28})\b/i

/**
 * What to keep of what someone put into a box for a friend's code. The invitation is one message ("Add me on TwoTickets with
 * code TT… and see how…"), and copying it copies all of it: then only the code is kept. Anything short stays as typed.
 */
export function friendCodeFrom(text: string): string {
  const found = text.length > 12 ? CODE.exec(text)?.[0].toUpperCase() : null
  return found ?? text.slice(0, 32)
}
