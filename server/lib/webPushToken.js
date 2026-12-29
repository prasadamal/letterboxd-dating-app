// How the web version's browsers are noted among the push tokens: "webpush:" and then the address and the two public keys
// the browser gave out, as base64url JSON { e: endpoint, p: p256dh, a: auth } (mobile/lib/webPush.web.ts writes it).
const PREFIX = 'webpush:'
// Where browsers' push services are. The server calls no other address, whatever a client sends.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/]

export const isWebPushToken = (token) => typeof token === 'string' && token.startsWith(PREFIX)

/** The browser's address and keys from what the web version registered, or null when they aren't what a browser gives. */
export function readWebPushToken(token) {
  if (!isWebPushToken(token) || token.length > 2000 || !/^[A-Za-z0-9_-]+$/.test(token.slice(PREFIX.length))) return null
  try {
    const { e, p, a } = JSON.parse(Buffer.from(token.slice(PREFIX.length), 'base64url').toString('utf8'))
    const url = new URL(e)
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !PUSH_HOSTS.some((host) => host.test(url.hostname))) return null
    const publicKey = Buffer.from(String(p), 'base64url')
    const auth = Buffer.from(String(a), 'base64url')
    if (publicKey.length !== 65 || publicKey[0] !== 4 || auth.length !== 16) return null
    return { endpoint: url.href, publicKey, auth }
  } catch {
    return null
  }
}
