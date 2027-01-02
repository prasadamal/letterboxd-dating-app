// What someone can search for, in one line under the film search box: a language, a star or director, a kind of film,
// what comes out next. Every one of them finds films (tests/searchIdeas.test.cjs asks the server's own search).
type Film = { genres?: string[] | null; origin_language?: string | null }

// People with several films in our list, by the cinema they are best known in.
const PEOPLE: Record<string, string[]> = {
  English: ['Christopher Nolan', 'Leonardo DiCaprio', 'Quentin Tarantino', 'Denis Villeneuve', 'Martin Scorsese', 'Steven Spielberg', 'Robert De Niro'],
  Malayalam: ['Mohanlal', 'Fahadh Faasil', 'Mammootty', 'Urvashi', 'Soubin Shahir'],
  Tamil: ['Mani Ratnam', 'Rajinikanth', 'Nayanthara', 'Kamal Haasan', 'Vijay Sethupathi'],
  Hindi: ['Shah Rukh Khan', 'Deepika Padukone', 'Aamir Khan', 'Tabu', 'Ranbir Kapoor'],
  Telugu: ['S. S. Rajamouli', 'Rashmika Mandanna', 'Mahesh Babu'],
  Kannada: ['Rishab Shetty', 'Rakshit Shetty'],
  Bengali: ['Satyajit Ray', 'Soumitra Chatterjee'],
  Korean: ['Bong Joon-ho', 'Song Kang-ho', 'Park Chan-wook'],
  Japanese: ['Hayao Miyazaki', 'Akira Kurosawa', 'Hirokazu Kore-eda'],
  Spanish: ['Pedro Almodóvar', 'Ricardo Darín'],
  French: ['Vincent Cassel', 'Jean-Pierre Jeunet'],
  Mandarin: ['Tony Leung', 'Zhang Yimou'],
  Italian: ['Sergio Leone', 'Federico Fellini']
}
// For someone whose favourites say nothing yet. Another one of them leads each day, so no cinema is always first.
const AT_HOME = ['Malayalam', 'Tamil', 'Hindi', 'Telugu', 'Kannada']
const ABROAD = ['Korean', 'Japanese', 'French', 'Hindi', 'Spanish']
const GENRES = ['Thriller', 'Comedy', 'Horror', 'Romance', 'Sci-Fi', 'Animation']

const turned = <T>(list: T[], by: number) => list.map((_, i) => list[(i + by) % list.length])
/** The most frequent first; each once. */
function byCount(words: string[]) {
  const counts = new Map<string, number>()
  for (const word of words) if (word) counts.set(word, (counts.get(word) || 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1]).map(([word]) => word)
}
const once = (words: string[]) => [...new Set(words)]

/**
 * About ten words to tap. `films`: the ones this person loves most, whose languages and genres come first. `day`: any number
 * that goes up by one a day, so that it is not the same stars for ever. `coming`: also what isn't out yet.
 */
export function searchIdeas({ films = [], abroad = false, day = 0, coming = true }: { films?: Film[]; abroad?: boolean; day?: number; coming?: boolean }): string[] {
  const languages = once([...byCount(films.map((f) => f.origin_language || '')).filter((l) => l !== 'English' && PEOPLE[l]), ...turned(abroad ? ABROAD : AT_HOME, day)]).slice(0, 3)
  const genres = once([...byCount(films.flatMap((f) => f.genres || [])).filter((g) => GENRES.includes(g)), ...turned(GENRES, day)]).slice(0, 2)
  const person = (language: string) => turned(PEOPLE[language], day)[0]
  const [one, two, three] = languages
  return [...(coming ? ['Upcoming'] : []), one, person(one), genres[0], two, person(two), person('English'), genres[1], three, person(three)]
}
