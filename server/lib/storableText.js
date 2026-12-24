// Half an emoji (some keyboards' delete key leaves one behind, and so does cutting a text in the middle of one) or a NUL
// character: the database refuses a text with either, and the member only reads that it couldn't be sent. Neither says
// anything, so they are taken out.
export function storableText(text) {
  if (text.isWellFormed() && !text.includes('\0')) return text
  return text.replaceAll('\0', '').replace(/\p{Surrogate}/gu, '')
}

/** The first `max` characters, never ending in half an emoji. */
export const cutText = (text, max) => storableText(text.slice(0, max))

/** Every text in a request, however deep it sits (a loop: a body can be nested deeper than calls can). */
export function storableBody(req, _res, next) {
  const rest = req.body && typeof req.body === 'object' ? [req.body] : []
  while (rest.length) {
    const node = rest.pop()
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'string') node[key] = storableText(value)
      else if (value && typeof value === 'object') rest.push(value)
    }
  }
  next()
}
