import { supabase } from '../supabaseClient.js'
import { logger } from '../lib/logger.js'
import { chatChannelName } from '../lib/chatChannel.js'

export { chatChannelName } from '../lib/chatChannel.js'

const SUBSCRIBE_TIMEOUT_MS = 5000

// Chat channels are public Supabase broadcast channels, so they only carry a content-free "changed" signal.
// Clients react by fetching messages through the authenticated API; a listener learns nothing else.
export async function broadcastChatEvent(conversationId, event) {
  if (!conversationId) return
  const payload = { at: Date.now() }
  const channel = supabase.channel(chatChannelName(conversationId), {
    config: { broadcast: { self: false } }
  })

  try {
    let timer
    await new Promise((resolve, reject) => {
      // Never wait on Realtime for long: the message is already saved.
      timer = setTimeout(() => reject(new Error('Realtime subscribe timed out')), SUBSCRIBE_TIMEOUT_MS)
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve(null)
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') reject(new Error(`Realtime channel ${status}`))
      })
    }).finally(() => clearTimeout(timer))

    await channel.send({ type: 'broadcast', event, payload })
  } catch (error) {
    logger.warn('Realtime broadcast failed', { conversationId, event, message: error.message })
  } finally {
    // The send is fire-and-forget: a failed clean-up must not become an unhandled rejection.
    Promise.resolve()
      .then(() => supabase.removeChannel(channel))
      .catch((error) => logger.warn('Realtime channel clean-up failed', { conversationId, message: error?.message }))
  }
}
