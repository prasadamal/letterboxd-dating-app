import type { ComponentProps } from 'react'
import type Ionicons from '@expo/vector-icons/Ionicons'
import { colors } from './theme'

export type ReactionKey = 'love' | 'hate' | 'meh' | 'skip'
type IconName = ComponentProps<typeof Ionicons>['name']

// The four answers, worded and coloured the same on Today's swipe deck, in lists and in challenges.
export const REACTIONS: { key: ReactionKey; label: string; icon: IconName; color: string }[] = [
  { key: 'love', label: 'Liked it', icon: 'heart', color: colors.pink },
  { key: 'hate', label: 'Didn’t like', icon: 'close', color: colors.red },
  { key: 'skip', label: 'Not seen', icon: 'eye-off-outline', color: colors.cyan },
  { key: 'meh', label: 'So-so', icon: 'remove', color: colors.gold }
]

export const reactionOf = (key: ReactionKey) => REACTIONS.find((r) => r.key === key) ?? REACTIONS[2]
