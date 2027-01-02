// A new film list that isn't saved yet, kept on the device like the Top 10 game: a page that reloads, or an app that Android
// closes, shouldn't cost anyone twenty films. It goes once the list is saved, and with the account (accountOnPhone.ts).
import type { ListFilm } from './filmLists'
import { box } from './topTen/box'

const KEY = 'twotickets_list_draft'
export type ListDraft = { title: string; films: ListFilm[] }

export function keepDraft(draft: ListDraft) {
  try {
    if (draft.title.trim() || draft.films.length) box()?.setItem(KEY, JSON.stringify(draft))
    else box()?.removeItem(KEY)
  } catch {
    // Not remembered; nothing else changes.
  }
}

export function forgetDraft() {
  try {
    box()?.removeItem(KEY)
  } catch {
    // Nothing was kept.
  }
}

export function keptDraft(): ListDraft | null {
  try {
    const kept = JSON.parse(box()?.getItem(KEY) || 'null') as ListDraft | null
    return kept && typeof kept.title === 'string' && Array.isArray(kept.films) && kept.films.every((film) => Number.isInteger(film?.id) && typeof film.title === 'string') ? kept : null
  } catch {
    return null
  }
}
