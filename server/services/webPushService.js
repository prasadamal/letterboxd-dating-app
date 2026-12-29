// Notifications for the web version (ariyoo.app/twotickets): straight to the browser's own push service, in place of
// Expo's, which knows phones' apps only. On an iPhone they work for TwoTickets on the Home Screen (iOS 16.4 and later).
//
// A browser hands out an address and two public keys. A message is encrypted for that browser (RFC 8291), so Apple,
// Google and Mozilla carry it without being able to read it, and signed as ours (VAPID, RFC 8292).
//
// Nothing to set up: the signing key is worked out from JWT_SECRET, one way, so it can't lead back to it. If JWT_SECRET
// ever changes, each browser signs up again with the new key the next time TwoTickets opens (mobile/lib/webPush.web.ts).
import crypto from 'node:crypto'
import { env } from '../config/env.js'
import { mapLimit } from '../lib/paging.js'
import { readWebPushToken } from '../lib/webPushToken.js'

const TIMEOUT_MS = 10_000
const AT_ONCE = 10
/** How long the push service keeps a message for a phone that is off. */
const KEEP_SECONDS = 24 * 60 * 60
const CONTACT = 'mailto:support@ariyoo.app'

const P256_ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551')

/** Our signing key pair. */
export function keyPairFrom(secret) {
  const bytes = Buffer.from(crypto.hkdfSync('sha256', secret, 'twotickets', 'web push signing key v1', 48))
  const scalar = (BigInt(`0x${bytes.toString('hex')}`) % (P256_ORDER - 1n)) + 1n
  const privateKey = Buffer.from(scalar.toString(16).padStart(64, '0'), 'hex')
  const ecdh = crypto.createECDH('prime256v1')
  ecdh.setPrivateKey(privateKey)
  return { privateKey, publicKey: ecdh.getPublicKey() }
}
let ours = null
const signingKeys = () => (ours ??= keyPairFrom(env.JWT_SECRET))

/** What a browser needs to sign up for our notifications. */
export const webPushPublicKey = () => signingKeys().publicKey.toString('base64url')

/** RFC 8291: one record, readable only by the browser that owns `publicKey` and `auth`. The last argument is for tests. */
export function encryptFor({ publicKey, auth }, text, { salt = crypto.randomBytes(16), privateKey } = {}) {
  const ecdh = crypto.createECDH('prime256v1')
  if (privateKey) ecdh.setPrivateKey(privateKey)
  else ecdh.generateKeys()
  const sender = ecdh.getPublicKey()
  const shared = ecdh.computeSecret(publicKey)
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), publicKey, sender])
  const secret = Buffer.from(crypto.hkdfSync('sha256', shared, auth, info, 32))
  const key = Buffer.from(crypto.hkdfSync('sha256', secret, salt, 'Content-Encoding: aes128gcm\0', 16))
  const nonce = Buffer.from(crypto.hkdfSync('sha256', secret, salt, 'Content-Encoding: nonce\0', 12))
  const cipher = crypto.createCipheriv('aes-128-gcm', key, nonce)
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()])
  const recordSize = Buffer.alloc(4)
  recordSize.writeUInt32BE(4096)
  return Buffer.concat([salt, recordSize, Buffer.from([sender.length]), sender, body])
}

// One signature serves a push service for half a day: Apple asks senders not to make a new one for each message.
const signatures = new Map()
const SIGNED_FOR_MS = 12 * 60 * 60 * 1000
export async function signatureFor(audience, now = Date.now()) {
  const known = signatures.get(audience)
  if (known && known.until - now > SIGNED_FOR_MS / 2) return known.header
  const { privateKey, publicKey } = signingKeys()
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const until = now + SIGNED_FOR_MS
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: audience, exp: Math.floor(until / 1000), sub: CONTACT })}`
  const key = await crypto.webcrypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: privateKey.toString('base64url'), x: publicKey.subarray(1, 33).toString('base64url'), y: publicKey.subarray(33).toString('base64url') },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  )
  const signed = await crypto.webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(text))
  const header = `vapid t=${text}.${Buffer.from(signed).toString('base64url')}, k=${publicKey.toString('base64url')}`
  signatures.set(audience, { header, until })
  return header
}

/** Sends { to, title, body, data } messages to browsers. `dead`: addresses that no longer exist, to be forgotten. */
export async function sendWebPush(messages) {
  const summary = { delivered: 0, failed: 0, errors: {}, dead: [] }
  const failed = (code) => {
    summary.failed += 1
    summary.errors[code] = (summary.errors[code] || 0) + 1
  }
  await mapLimit(messages, AT_ONCE, async ({ to, title, body, data = {} }) => {
    const browser = readWebPushToken(to)
    if (!browser) return void failed('InvalidWebPush')
    try {
      const response = await fetch(browser.endpoint, {
        method: 'POST',
        headers: {
          Authorization: await signatureFor(new URL(browser.endpoint).origin),
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: String(KEEP_SECONDS),
          Urgency: data.event === 'daily_game' ? 'normal' : 'high'
        },
        body: encryptFor(browser, JSON.stringify({ title, body, data })),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      await response.body?.cancel()
      if (response.ok) return void (summary.delivered += 1)
      failed(`WebPush${response.status}`)
      // Not found or gone: notifications were switched off, or the browser's data was cleared.
      if (response.status === 404 || response.status === 410) summary.dead.push(to)
    } catch {
      failed('WebPushRequestFailed')
    }
  })
  return summary
}
