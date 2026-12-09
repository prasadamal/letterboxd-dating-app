// What the share cards say, worked out without React so it can be tested.
import type { DailyResults } from './types'

export type DailyStory = {
  number: number
  tiles: ('love' | 'hate' | 'meh' | 'skip' | null)[]
  liked: number
  disliked: number
  unseen: number
  agreement: number | null
  verdict: string | null
  hotTake: string | null
  streak: number
}

const short = (title: string) => title.replace(/\s*\(\d{4}\)$/, '')

export function dailyStory(results: DailyResults): DailyStory {
  const rated = results.films.filter((f) => f.myRating)
  const agreement = results.comparable ? Math.round((results.agreed / results.comparable) * 100) : null
  // The boldest answer against the crowd today, if any (needs a clear majority the other way).
  let hotTake: string | null = null
  let boldest = 0
  for (const f of rated) {
    const pct = f.likedPercent
    if (pct == null) continue
    if (f.myRating === 'hate' && pct >= 70 && pct > boldest) {
      boldest = pct
      hotTake = `Didn’t like ${short(f.title)}. ${pct}% did.`
    }
    if (f.myRating === 'love' && pct <= 30 && 100 - pct > boldest) {
      boldest = 100 - pct
      hotTake = `Loved ${short(f.title)}. Only ${pct}% did.`
    }
  }
  return {
    number: results.number,
    tiles: results.films.map((f) => f.myRating ?? null),
    liked: rated.filter((f) => f.myRating === 'love').length,
    disliked: rated.filter((f) => f.myRating === 'hate').length,
    unseen: rated.filter((f) => f.myRating === 'skip').length,
    agreement,
    verdict: agreement == null ? null : agreement >= 70 ? 'Certified crowd-pleaser' : agreement <= 35 ? 'Proud contrarian 🌶️' : 'Nicely balanced',
    hotTake,
    streak: results.streak?.current ?? 0
  }
}

/** The text that goes with the picture (and replaces it when a picture can't be shared). */
export function dailyStoryText(story: DailyStory, shareText: string, webUrl: string) {
  return [shareText, story.hotTake ? `🌶️ ${story.hotTake}` : null, `Play today's ten: ${webUrl}`].filter(Boolean).join('\n')
}

/**
 * The match card says why you clicked, never who with: no names, no photos. Only a film you both
 * can't stand / both love and the percentage.
 */
export function matchStoryLine({ sharedHate, sharedFavourite, firstShared }: { sharedHate?: string | null; sharedFavourite?: string | null; firstShared?: string | null }) {
  if (sharedHate) return `We matched over not standing ${short(sharedHate)}`
  if (sharedFavourite) return `We matched over loving ${short(sharedFavourite)} most`
  if (firstShared) return `We matched over ${short(firstShared)}`
  return 'We matched on film taste'
}
