import type { Credits } from './credits'
import type { Upcoming } from './outDate'

export type PlatformStatus = {
  datingLaunched: boolean
  datingLaunchedAt: string | null
  // Signed-in only (/platform/status/me): regional launch for the member's country.
  globalLaunched?: boolean
  regionOnly?: boolean
  // Where People (meeting new people, dates) can open (null: anywhere), and whether the member is there.
  datingCountries?: string[] | null
  inDatingCountry?: boolean
  country?: { name: string; open: boolean } | null
  // People who paused dating keep Chats while they still have matches.
  hasMatches?: boolean
  // Film lists are switched on (server/routes/lists.js).
  filmLists?: boolean
}

export type Gender = 'male' | 'female' | 'nonbinary'

export type ProfilePrompt = { key: string; answer: string; question?: string }

export type Streak = {
  current: number
  best: number
  playedToday: boolean
  // One missed day a week is forgiven (server/lib/streaks.js). Older servers send no freeze.
  freeze?: { ready: boolean; pending: boolean; usedOn: string | null }
  saved?: string | null
}

export type User = {
  id: string
  email: string
  name: string
  // Null for accounts made with the short sign-up (name, Google, top four) until dates are turned on.
  age: number | null
  city: string
  country: string
  gender: Gender | 'other' | null
  bio: string
  hobbies: string[]
  avatar_url: string | null
  photo_url?: string | null
  profile_completion?: number
  matchmaking_enabled?: boolean
  email_verified?: boolean
  google_connected?: boolean
  apple_connected?: boolean
  discovery_prefs?: { minAge?: number; maxAge?: number; countries?: string[]; minScore?: number }
  interested_in?: Gender[]
  dating_enabled?: boolean
  prompts?: ProfilePrompt[]
  streak?: Streak
  plus?: { active: boolean; until: string | null }
  taste_card_public?: boolean
  referral_code?: string | null
  verification_status?: 'unverified' | 'pending' | 'verified' | 'rejected'
  verified_at?: string | null
  loved: string[]
  hated: string[]
  favorite?: { id: number; title: string | null; name?: string | null; year?: number | null; genres?: string[] } | null
  // Picks: the two films they love most (the first is also `favorite`) and the two they can't stand.
  topFilms?: TopFilm[]
  hatedFilms?: TopFilm[]
}

// A picked film, or one on both watchlists: enough to draw a poster.
export type TopFilm = { id: number; title: string; year?: number | null; genres?: string[]; origin_language?: string | null; poster_url?: string | null }

// love: liked it · hate: didn't · meh: seen it, so-so · skip: haven't seen it
export type Reaction = 'love' | 'hate' | 'meh' | 'skip'

export type FavoriteRelation = { title: string; relation: 'same' | 'you_liked' | 'you_disliked' | 'not_rated' }

export type Movie = {
  id: number
  title: string
  year: number
  genres?: string[]
  origin_language?: string
  popularity?: number
  // Daily films only: how everyone has rated it so far (revealed after you swipe).
  community?: { likedPercent: number | null; votes: number }
  // A free poster image (public domain) when the film has one; otherwise the app draws its own.
  poster_url?: string | null
  // Daily films only: which of the day's ten slots this film fills ("Hidden gem", "Director's pick: …").
  slot?: { slot: string; label: string; note?: string; faceOff?: string }
}

export type MatchConfidence = 'none' | 'low' | 'medium' | 'high'

export type DatingProfile = User & {
  score: number
  // A random card in the deck (any taste, any cinema), so anyone can meet anyone.
  wildcard?: boolean
  // False when the score is only the 50% starting point (nothing to go on yet): no % is shown.
  scored?: boolean
  // Shared picks, the strongest part of the match: films you both love most and films you both can't
  // stand (their ids), and how many in all.
  sharedTopIds?: number[]
  sharedTopCount?: number
  sharedBottomIds?: number[]
  sharedPickCount?: number
  // Why you match, in plain words, most telling first; and how sure the score is.
  reasons?: string[]
  confidence?: MatchConfidence
  // Films you both rated the same way, rarest first.
  sharedCount?: number
  sharedLoved?: string[]
  sharedHated?: string[]
  favorite?: FavoriteRelation | null
  topFilms?: TopFilm[]
  hatedFilms?: TopFilm[]
  prompts?: ProfilePrompt[]
  personality?: PersonalityBadgeData | null
  hotTake?: HotTakeBadgeData | null
  tasteSummary?: string
  likedLine?: string | null
  dislikedLine?: string | null
}

export type Match = DatingProfile & {
  matchId?: string | number
  chatUnlocked?: boolean
  introPending?: boolean
}

export type ConversationPreview = {
  matchId: string | number
  peer: { id: string; name: string; age?: number; avatar_url?: string | null }
  compatibility: number
  chatUnlocked: boolean
  unread?: number
  lastActivity?: string
  lastMessage: { text: string; at: string; fromSelf: boolean } | null
}

export type ChatMessage = {
  id: number | string
  from_user_id: string
  to_user_id: string
  text: string
  created_at: string
  read_at?: string | null
}

export type FilmItem = {
  id: number
  title: string
  year: number
  genres: string[]
  origin_language?: string
  tags: string[]
  myRating: Reaction | null
  // Search only: why a film matched when it wasn't its title ("Directed by Christopher Nolan").
  matchNote?: string
  // Only on a film that isn't out yet: it can be saved for later, but not rated, logged or picked.
  upcoming?: Upcoming
  // Cast, director and music, where somebody is known.
  credits?: Credits
  // People's chart only
  rank?: number | null
  likedPercent?: number | null
  votes?: number
}

export type Collection = { key: string; name: string; count: number }

export type Friend = DatingProfile

/** Someone who used your friend code: only what it takes to recognise them, until you accept. */
export type FriendRequest = { id: string; name: string; photo_url?: string | null }

/** `requests` wait for you, `sent` counts the ones you made that nobody has answered. Older servers send neither. */
export type FriendsAnswer = { friends: Friend[]; myCode: string; requests?: FriendRequest[]; sent?: number }

export type CompareLead = {
  id: number
  mine: Reaction | null
  theirs: Reaction | null
  film: { id: number; title: string; year?: number | null; genres?: string[]; origin_language?: string; poster_url?: string | null }
}

export type TasteComparison = {
  // One both loved, one split, one to watch next; a category with no film is null. Older servers send none.
  highlights?: { bothLoved: CompareLead | null; split: CompareLead | null; nextWatch: (CompareLead & { forWhom: 'both' | 'you' | 'them' }) | null }
  person: DatingProfile
  myPersonality?: PersonalityBadgeData | null
  score: number
  sharedCount: number
  conflicts: number
  sharedLoved: string[]
  sharedHated: string[]
  theirFavorite: FavoriteRelation | null
  myFavorite: string | null
  // Shared picks (ids), films one of you loves and the other can't stand, and why you match.
  sharedTopIds?: number[]
  sharedBottomIds?: number[]
  pickClashes?: string[]
  reasons?: string[]
  confidence?: MatchConfidence
  scored?: boolean
  isMatch?: boolean
  theirTopFilms?: TopFilm[]
  myTopFilms?: TopFilm[]
  theirHatedFilms?: TopFilm[]
  myHatedFilms?: TopFilm[]
  // Films on both watchlists (only the overlap is shared).
  bothWatchlist?: TopFilm[]
  watchTogether: { forYou: string[]; forThem: string[] }
}

export type TasteStats = {
  liked: number
  disliked: number
  notSeen: number
  likeRate: number | null
  topGenres: { name: string; count: number }[]
  topLanguages: { name: string; count: number }[]
  topDecades: { name: string; count: number }[]
  leastLikedGenres: { name: string; count: number }[]
  personality?: Personality
  // Film level and the favourites it opened (older servers send none).
  level?: FilmLevel
  favourites?: { key: string; value: string }[]
  hotTakes?: HotTakes
  // Film stamps (server/lib/filmStamps.js); older servers send none.
  stamps?: Stamp[]
  nextStamp?: Stamp | null
  stampPins?: string[]
  shownStamps?: StampBadge[]
}

export type StampTier = 'bronze' | 'silver' | 'gold'
export type StampGroup = 'cinemas' | 'directors' | 'eras' | 'genres' | 'habits'

// One stamp and how close the next tier is. `tier` null while it is still locked.
export type Stamp = {
  key: string
  group: StampGroup
  name: string
  glyph: string
  tier: StampTier | null
  count: number
  at: number
  next: { tier: StampTier; at: number; left: number } | null
}

// What others see of a stamp: never how many films.
export type StampBadge = { key: string; name: string; glyph: string; tier: StampTier }

export type FilmFinish = 'silver' | 'gold' | 'platinum' | 'rainbow'

// The more films you've seen and rated, the higher (server/lib/filmLevel.js).
export type FilmLevel = {
  number: number
  key: string
  name: string
  emoji: string
  finish: string | null
  count: number
  from: number
  next: { name: string; emoji: string; at: number; left: number; gives: string } | null
}

// What others see of it: never how many films.
export type LevelBadgeData = { key: string; name: string; emoji: string; finish: string | null }

export type HotTakeBadgeData = { key: string; name: string; emoji: string; count: number }

export type HotTakes = {
  count: number
  badge: HotTakeBadgeData | null
  takes: { movieId: number; title: string; rating: 'love' | 'hate'; crowdPercent: number | null }[]
}

export type PersonalityBadgeData = { key: string; name: string; emoji: string; colors: string[]; level?: LevelBadgeData | null; stamps?: StampBadge[] }

export type Personality = Omit<PersonalityBadgeData, 'level' | 'stamps'> & {
  tagline: string
  traits: string[]
  ready: boolean
  progress?: { rated: number; needed: number }
}

export type DailyFilmResult = {
  id: number
  title: string
  year: number
  genres: string[]
  origin_language?: string
  myRating: Reaction | null
  likes: number
  dislikes: number
  notSeen: number
  likedPercent: number | null
}

export type DebateFilm = { id: number; title: string; myRating: Reaction; likes: number; dislikes: number; votes: number; likedPercent: number }

export type DailyResults = {
  day: string
  number: number
  played: number
  total: number
  complete: boolean
  agreed: number
  comparable: number
  mostDivisive: { id: number; title: string; likedPercent: number } | null
  crowdFavourite: { id: number; title: string; likedPercent: number } | null
  // One film you and the room both liked, one where it went the other way (older servers send none).
  level?: FilmLevel | null
  debate?: { enough: boolean; minVotes: number; mostVotes: number; agreed: DebateFilm | null; disagreed: DebateFilm | null }
  shareText: string
  streak: Streak
  films: DailyFilmResult[]
}

export type LikesYou = { count: number; plus: boolean; profiles: DatingProfile[] }
