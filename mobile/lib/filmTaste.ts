// "What do you watch?" at sign-up: languages and genres to start the top ten from. An empty list means all of them, which
// is also what it starts with. The server has the same names (server/lib/films/starterPicks.js). Pure, so the rules are
// tested on their own (tests/filmTaste.test.cjs).
export type FilmTaste = { languages: string[]; genres: string[] }
export const EVERYTHING: FilmTaste = { languages: [], genres: [] }

/** Each language with its name in its own letters. "World" is every other language. */
export const LANGUAGES = [
  { name: 'Hindi', own: 'हिन्दी' },
  { name: 'English', own: 'English' },
  { name: 'Malayalam', own: 'മലയാളം' },
  { name: 'Tamil', own: 'தமிழ்' },
  { name: 'Telugu', own: 'తెలుగు' },
  { name: 'Kannada', own: 'ಕನ್ನಡ' },
  { name: 'Bengali', own: 'বাংলা' },
  { name: 'Marathi', own: 'मराठी' },
  { name: 'Korean', own: '한국어' },
  { name: 'Japanese', own: '日本語' },
  { name: 'World', own: '🌍' }
]
export const GENRES = ['Action', 'Comedy', 'Romance', 'Drama', 'Thriller', 'Horror', 'Sci-Fi', 'Crime', 'Animation']

/** A tap on one of them: in, or out again. The last one out, or every one in, is "All" again. */
export function toggle(chosen: string[], name: string, all: string[]): string[] {
  const next = chosen.includes(name) ? chosen.filter((n) => n !== name) : all.filter((n) => n === name || chosen.includes(n))
  return next.length === all.length ? [] : next
}

const words = (chosen: string[], all: string) => (!chosen.length ? all : chosen.length <= 2 ? chosen.join(', ') : `${chosen[0]} +${chosen.length - 1}`)

/** "Hindi, Tamil · Comedy" */
export const tasteLabel = ({ languages, genres }: FilmTaste) => `${words(languages, 'All languages')} · ${words(genres, 'All genres')}`

/** What the server is asked for: the next thirty for each `shuffle`. */
export function tastePath({ languages, genres }: FilmTaste, shuffle: number): string {
  const list = (key: string, names: string[]) => (names.length ? `&${key}=${encodeURIComponent(names.join(','))}` : '')
  return `/movies/starter-picks?shuffle=${shuffle}${list('languages', languages)}${list('genres', genres)}`
}
