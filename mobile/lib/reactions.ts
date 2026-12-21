import type { ComponentProps } from 'react'
import type { Ionicons } from '@expo/vector-icons'
import { colors } from './theme'

export type ReactionKey = 'love' | 'hate' | 'meh' | 'skip'
type IconName = ComponentProps<typeof Ionicons>['name']

// The four answers, worded and coloured as on Today's swipe deck, in the order they are offered.
export const REACTIONS: { key: ReactionKey; label: string; icon: IconName; color: string }[] = [
  { key: 'love', label: 'Loved it', icon: 'heart', color: colors.pink },
  { key: 'hate', label: 'Didn’t like', icon: 'close', color: colors.red },
  { key: 'skip', label: 'Not seen', icon: 'eye-off-outline', color: colors.cyan },
  { key: 'meh', label: 'Seen, so-so', icon: 'remove', color: colors.gold }
]

export const reactionOf = (key: ReactionKey) => REACTIONS.find((r) => r.key === key) ?? REACTIONS[2]
