// What a film personality shows, on the You page and in the picture made of it. Without React, so it can be tested.
import type { LevelBadgeData, Personality } from './types'

export const FAVOURITE_LABELS: Record<string, string> = { decade: 'Favourite decade', gem: 'Rarest favourite', star: 'Favourite actor', director: 'Favourite director' }
// The film level says it (the chip is for app versions without levels).
const LEVEL_CHIP = 'Film buff 🎓'

export type Favourite = { key: string; value: string }

export const shownTraits = (personality: Personality, level?: LevelBadgeData | null) =>
  level ? personality.traits.filter((t) => t !== LEVEL_CHIP) : personality.traits

export const shownFavourites = (favourites: Favourite[] = []) => favourites.filter((f) => FAVOURITE_LABELS[f.key])

// Shortened here: in a browser the picture would cut a long title in the middle of a letter.
const LONGEST = 22
const fitted = (value: string) => {
  const letters = [...value]
  return letters.length > LONGEST ? `${letters.slice(0, LONGEST - 2).join('').trimEnd()}…` : value
}

export type PersonalityStory = {
  name: string
  emoji: string
  tagline: string
  colors: [string, string]
  level: string | null
  finish: string | null
  traits: string[]
  favourites: { label: string; value: string }[]
}

/** The picture shows the personality only: no name, no photo, no link to the member. Null until there is one. */
export function personalityStory(personality?: Personality | null, level?: LevelBadgeData | null, favourites?: Favourite[]): PersonalityStory | null {
  if (!personality?.ready) return null
  return {
    name: personality.name,
    emoji: personality.emoji,
    tagline: personality.tagline,
    colors: personality.colors as [string, string],
    level: level ? `${level.emoji} ${level.name}` : null,
    finish: level?.finish ?? null,
    traits: shownTraits(personality, level).slice(0, 3),
    favourites: shownFavourites(favourites)
      .slice(0, 3)
      .map((f) => ({ label: FAVOURITE_LABELS[f.key], value: fitted(f.value) }))
  }
}

/** Goes out instead of the picture where a phone or browser can't share one. */
export const personalityStoryText = (story: PersonalityStory, webUrl: string) =>
  `My film personality on TwoTickets: ${story.emoji} ${story.name}. What's yours? ${webUrl}`
