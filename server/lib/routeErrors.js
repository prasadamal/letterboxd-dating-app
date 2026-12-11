// The dating service throws plain errors with a message meant for the member (a bad target, nothing to
// undo, a wrong referral code). Anything else, such as a database error, is a server fault: its text can
// hold row values, so it is logged and the member gets a general message with a 500 (the app may retry).
const MEMBER_CODES = new Set(['NO_SWIPE', 'MATCH_LOCKED'])
export function memberError(error) {
  return error instanceof Error && (!error.code || MEMBER_CODES.has(error.code)) && !('details' in error) && !('hint' in error)
}
export function sendFailure(res, error, fallback) {
  if (memberError(error)) return res.status(400).json({ message: error.message || fallback, ...(error.code ? { code: error.code } : {}) })
  console.error(error)
  return res.status(500).json({ message: fallback })
}
