// Who makes a film, for its row: the first of the cast, then who directs and who makes the music. The server keeps them up to
// date (server/services/filmNewsService.js); older servers send none.

export type Credits = { directors: string[]; cast: string[]; music: string[] }

const both = (names: string[]) => names.join(' & ')

/** Up to two short lines: "With Ranbir Kapoor, Alia Bhatt" and "Directed by Sanjay Leela Bhansali · Music by …". */
export function creditLines(credits?: Credits | null): string[] {
  if (!credits) return []
  const crew = [credits.directors.length ? `Directed by ${both(credits.directors)}` : '', credits.music.length ? `Music by ${both(credits.music)}` : '']
  return [credits.cast.length ? `With ${credits.cast.join(', ')}` : '', crew.filter(Boolean).join(' · ')].filter(Boolean)
}

/** Why the search found the film ("With Lena"), unless the lines above name them anyway. */
export function extraNote(note?: string | null, credits?: Credits | null): string | null {
  if (!note) return null
  const name = note.replace(/^(Directed by|With|Music by) /, '')
  const named = credits ? [...credits.directors, ...credits.cast, ...credits.music] : []
  return name !== note && named.includes(name) ? null : note
}
