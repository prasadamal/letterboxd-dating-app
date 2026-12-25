import { createClient, type RealtimeChannel } from '@supabase/supabase-js'
import Constants from 'expo-constants'

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || (Constants.expoConfig?.extra?.supabaseUrl as string | undefined)
const anonKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || (Constants.expoConfig?.extra?.supabaseAnonKey as string | undefined)

let client: ReturnType<typeof createClient> | null = null

function getClient() {
  if (!url || !anonKey) return null
  if (!client) {
    client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  }
  return client
}

type ChatHandlers = {
  onMessage?: () => void
  onRead?: () => void
}

// Supabase gives everyone who asks for the same channel name the same channel, so removing it for one screen
// cut off the others: with a chat open twice, closing the top one left the one underneath without live messages.
// Each chat's channel is therefore shared here, and left only when its last screen closes.
const chats = new Map<string, { channel: RealtimeChannel; screens: Set<ChatHandlers> }>()

// The server only broadcasts "something changed" signals (no message content) on these channels.
export function subscribeChatChannel(channelName: string, handlers: ChatHandlers) {
  const sb = getClient()
  if (!sb) return () => {}

  // A copy, so the same handlers given twice still count as two screens.
  const screen = { ...handlers }
  let chat = chats.get(channelName)
  if (chat) {
    chat.screens.add(screen)
  } else {
    const screens = new Set([screen])
    const channel = sb
      .channel(channelName, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'message' }, () => screens.forEach((each) => each.onMessage?.()))
      .on('broadcast', { event: 'read' }, () => screens.forEach((each) => each.onRead?.()))
      .subscribe()
    chat = { channel, screens }
    chats.set(channelName, chat)
  }

  const { channel, screens } = chat
  return () => {
    if (!screens.delete(screen) || screens.size) return
    chats.delete(channelName)
    sb.removeChannel(channel)
  }
}
