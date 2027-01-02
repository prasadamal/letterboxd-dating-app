import express from 'express'
import { deleteUserRating, getUserProfile, getUserRating, rateMovie, ensureUserProfile } from '../db.js'
import { authMiddleware } from '../middleware/auth.js'
import { AppError, asyncHandler } from '../middleware/errors.js'
import { filmsAlreadySeenBy, filmsNotStoredYet, getCollections, getTopFilmsPage, searchFilmsNow } from '../services/filmService.js'
import { filmRowsById } from '../services/filmCatalogueService.js'
import { assertOut, comingFilms } from '../services/comingService.js'
import { importLetterboxd } from '../services/letterboxdImportService.js'
import { COLLECTIONS, LEGACY_COLLECTIONS } from '../data/curatedFilmsMeta.js'
import { editorialPicks, newFilmsWith, starterPicks, tastePicks, TASTE_GENRES, TASTE_LANGUAGES } from '../lib/films/starterPicks.js'
import { recordDailyActivity } from '../services/growthService.js'
import { dailyNumber, getDailyMoviesWithCommunity, getDailyResults } from '../services/dailyService.js'
import { addedForExplore } from '../services/yearListService.js'
import { touchFilmNews } from '../services/filmNewsService.js'
import { touchPosters } from '../services/posterAheadService.js'
import { addToWatchlist, listWatchlist, parseMovieId, removeFromWatchlist } from '../services/watchlistService.js'
import { addDiaryEntry, deleteDiaryEntry, listDiary, listRatedForDiary, updateDiaryEntry } from '../services/diaryService.js'

const router = express.Router()

// Films are asked for: the moment to see whether new ones were announced.
router.use((_req, _res, next) => {
  touchFilmNews()
  touchPosters()
  next()
})

// Today's films still to rate, each with the crowd's verdict so far (shown after you swipe).
router.get('/daily', authMiddleware, async (req, res) => {
  try {
    const movies = await getDailyMoviesWithCommunity(req.user.id)
    return res.json({ movies, number: dailyNumber() })
  } catch (error) {
    console.error(error)
    return res.status(500).json({ message: 'Could not load daily movies' })
  }
})

// How you and everyone voted on today's films, plus a Wordle-style share line.
router.get(
  '/daily/results',
  authMiddleware,
  asyncHandler(async (req, res) => {
    return res.json({ results: await getDailyResults(req.user.id, undefined, { account: req.account }) })
  })
)

// Only what the lists know, each once: "Hindi,Klingon,Hindi" is Hindi.
const chosen = (value, known) => (typeof value === 'string' ? known.filter((name) => value.split(',').includes(name)) : [])

// Films to pick a top four from at sign-up: the best known in the languages and genres they chose (?languages=Hindi,Tamil
// &genres=Comedy), the next ones for each shuffle; for someone who watches everything a random global mix, new each time.
router.get(
  '/starter-picks',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const shuffle = Math.min(1000, Math.max(0, Math.floor(Number(req.query.shuffle)) || 0))
    const languages = chosen(req.query.languages, TASTE_LANGUAGES)
    const genres = chosen(req.query.genres, TASTE_GENRES)
    if (languages.length || genres.length) return res.json({ films: tastePicks({ languages, genres, page: shuffle }) })
    return res.json({ films: starterPicks(`${req.user.id}:${shuffle}`) })
  })
)

// Explore's editorial picks: 15 unanswered films, a global mix; ?shuffle=N gives a new mix.
router.get(
  '/editorial',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const shuffle = Math.min(1000, Math.max(0, Math.floor(Number(req.query.shuffle)) || 0))
    const [answered, notStored, added, coming] = await Promise.all([filmsAlreadySeenBy(req.user.id), filmsNotStoredYet(), addedForExplore().catch(() => []), comingFilms()])
    const fresh = newFilmsWith(added.filter((film) => !coming(film)))
    const films = editorialPicks(req.user.id, new Set([...answered, ...notStored]), { shuffle, fresh }).map((f) => ({
      id: f.id,
      title: f.title,
      year: f.year,
      genres: f.genres,
      origin_language: f.origin_language,
      poster_url: f.poster_url,
      tags: [],
      myRating: null
    }))
    return res.json({ films, shuffle })
  })
)

router.get(
  '/search',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const { films, more } = await searchFilmsNow(req.user.id, typeof req.query.q === 'string' ? req.query.q : '')
    return res.json({ films, more })
  })
)

// People's chart: films ranked by how many people liked them; optional ?collection=east_asian, canon etc.
router.get(
  '/top',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const tag = typeof req.query.collection === 'string' && (COLLECTIONS[req.query.collection] || LEGACY_COLLECTIONS[req.query.collection]) ? req.query.collection : undefined
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50))
    const offset = Math.min(100_000, Math.max(0, Math.floor(Number(req.query.offset)) || 0))
    // ?fresh=1 leaves out films the member already answered or logged (Explore and the diary picker).
    const fresh = req.query.fresh === '1' || req.query.fresh === 'true'
    const { films, nextOffset } = await getTopFilmsPage(req.user.id, { tag, limit, offset, fresh })
    return res.json({ films, collection: tag || null, nextOffset })
  })
)

// Import ratings, likes, diary and watchlist from the member's own Letterboxd export (read on the phone).
// One import per member at a time, then a short pause: it is heavy, and repeating it adds nothing.
const importing = new Map()
const IMPORT_PAUSE_MS = 30_000
router.post(
  '/import/letterboxd',
  authMiddleware,
  asyncHandler(async (req, res) => {
    const userId = req.user.id
    const last = importing.get(userId)
    if (last === 'running' || (typeof last === 'number' && Date.now() - last < IMPORT_PAUSE_MS)) {
      throw new AppError('An import just ran. Try again in a minute.', 429, 'IMPORT_BUSY')
    }
    importing.set(userId, 'running')
    try {
      const result = await importLetterboxd(userId, req.body)
      return res.json({ result })
    } finally {
      importing.set(userId, Date.now())
    }
  })
)

router.get(
  '/collections',
  authMiddleware,
  asyncHandler(async (req, res) => {
    return res.json({ collections: await getCollections() })
  })
)

// Films you want to watch later, newest first.
router.get(
  '/watchlist',
  authMiddleware,
  asyncHandler(async (req, res) => res.json({ films: await listWatchlist(req.user.id) }))
)

router.put(
  '/:id/watchlist',
  authMiddleware,
  asyncHandler(async (req, res) => res.json(await addToWatchlist(req.user.id, parseMovieId(req.params.id))))
)

router.delete(
  '/:id/watchlist',
  authMiddleware,
  asyncHandler(async (req, res) => res.json(await removeFromWatchlist(req.user.id, parseMovieId(req.params.id))))
)

// Film diary: every viewing with its date, an optional half-star rating, a note and a rewatch flag.
router.get(
  '/diary',
  authMiddleware,
  asyncHandler(async (req, res) => {
    // The Perfect 5/5 shelf asks for just its films each time You opens, not for the whole diary.
    if (req.query.only === 'perfect') return res.json({ entries: await listDiary(req.user.id, { perfect: true }), rated: [] })
    const entries = await listDiary(req.user.id)
    // Films rated in Today or Explore show in the diary too. If they can't be read, the diary still opens.
    const rated = await listRatedForDiary(req.user.id, new Set(entries.map((e) => e.film.id))).catch((error) => {
      console.error(error)
      return []
    })
    return res.json({ entries, rated })
  })
)

router.post(
  '/:id/diary',
  authMiddleware,
  asyncHandler(async (req, res) => res.status(201).json({ entry: await addDiaryEntry(req.user.id, req.params.id, req.body) }))
)

router.patch(
  '/diary/:entryId',
  authMiddleware,
  asyncHandler(async (req, res) => res.json({ entry: await updateDiaryEntry(req.user.id, req.params.entryId, req.body) }))
)

router.delete(
  '/diary/:entryId',
  authMiddleware,
  asyncHandler(async (req, res) => res.json(await deleteDiaryEntry(req.user.id, req.params.entryId)))
)

router.post('/:id/rate', authMiddleware, async (req, res) => {
  try {
    const { reaction } = req.body
    // Not a film id (e.g. /movies/abc/rate): a bad request, not "Could not save rating" with a 500.
    const id = Number(req.params.id)
    if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647) return res.status(400).json({ message: 'Invalid film', code: 'VALIDATION_ERROR' })
    // With the film: the answer this one replaces (null if none), so Undo can put it back instead of losing it.
    const [film, previous] = await Promise.all([filmRowsById([id], { fromList: false }), getUserRating(req.user.id, id).catch(() => undefined)])

    if (!film.has(id)) {
      return res.status(404).json({ message: 'Movie not found' })
    }

    // love: liked it · hate: didn't · meh: seen it, so-so · skip: haven't seen it
    if (!['love', 'hate', 'meh', 'skip'].includes(reaction)) {
      return res.status(400).json({ message: 'Invalid reaction' })
    }

    await assertOut([film.get(id)])
    await rateMovie(req.user.id, id, reaction)
    // The rest needs the answer to be saved, but not each other.
    const [user, streak] = await Promise.all([
      getUserProfile(req.user.id, { account: req.account }),
      // A failed streak update must never lose the rating.
      recordDailyActivity(req.user.id, undefined, { account: req.account }).catch(() => null),
      // Loved or hated means you have seen it: it leaves your watchlist. Best effort, never fails the rating.
      reaction === 'skip' ? null : removeFromWatchlist(req.user.id, id).catch(() => null)
    ])
    return res.json({ ok: true, user: ensureUserProfile(streak ? { ...user, streak } : user), streak, ...(previous !== undefined ? { previous } : {}) })
  } catch (error) {
    if (error.code === 'FILM_NOT_OUT') return res.status(error.status).json({ message: error.message, code: error.code })
    console.error(error)
    return res.status(500).json({ message: 'Could not save rating' })
  }
})

// Undo of a fresh answer that had nothing before it: the film is unanswered again (it comes back to the
// daily ten). An answer that replaced an older one is undone by sending the older one to /rate instead.
router.delete(
  '/:id/rate',
  authMiddleware,
  asyncHandler(async (req, res) => {
    await deleteUserRating(req.user.id, parseMovieId(req.params.id))
    return res.json({ ok: true })
  })
)

export default router
