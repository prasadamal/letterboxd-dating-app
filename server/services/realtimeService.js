import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'
import { chatChannelName } from '../lib/chatChannel.js'

export { chatChannelName } from '../lib/chatChannel.js'

const SEND_TIMEOUT_MS = 5000

// Chat channels are public Supabase broadcast channels, so they only carry a content-free "changed" signal.
// Clients react by fetching messages through the authenticated API; a listener learns nothing else.
//
// The signal is one request to Realtime's HTTP endpoint, which Supabase recommends for sending from a server: no
// connection to open, join and close each time, and nothing left running afterwards in a Supabase function worker.
// https://supabase.com/docs/guides/realtime/broadcast#broadcast-using-the-rest-api
export async function broadcastChatEvent(conversationId, event) {
  if (!conversationId) return
  const topic = encodeURIComponent(chatChannelName(conversationId))
  const url = `${env.SUPABASE_URL.replace(/\/+$/, '')}/realtime/v1/api/broadcast/${topic}/events/${encodeURIComponent(event)}`
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ at: Date.now() }),
      // Never wait on Realtime for long: the message is already saved.
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
    })
    await response.body?.cancel()
    if (response.status !== 202) throw new Error(`Realtime answered ${response.status}`)
  } catch (error) {
    logger.warn('Realtime broadcast failed', { conversationId, event, message: error.message })
  }
}
