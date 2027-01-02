/**
 * The screen a tapped notification opens; null for one that only brings TwoTickets to the front. The server sends
 * { event, fromUserId | peerId | kind | code }. public/sw.js has the same list for a browser where TwoTickets was closed.
 */
export function notificationTarget(data: Record<string, unknown>): string | null {
  switch (data.event) {
    case 'new_message':
      return typeof data.fromUserId === 'string' ? `/chat/${encodeURIComponent(data.fromUserId)}` : null
    case 'new_match':
      return '/messages'
    case 'challenge_answered':
      return data.kind === 'three' ? '/friend-challenge' : null
    case 'friend_request':
    case 'friend_accepted':
      return '/friends'
    case 'list_film_out':
      return typeof data.code === 'string' ? `/list/?code=${encodeURIComponent(data.code)}` : '/dating'
    case 'daily_game':
      return '/home'
    default:
      return null
  }
}
