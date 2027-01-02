// What the admin app on ariyoo.app/control needs beyond the older admin page: the first page's numbers, members, films, the
// day's ten and the log. Mounted in admin.js, behind its sign-in. Whatever changes something is written to the log.
import express from 'express'
import { z } from 'zod'
import { AppError, asyncHandler } from '../middleware/errors.js'
import { countryField, filmIdField, nameField, validateBody } from '../middleware/validate.js'
import { writeAuditLog } from '../services/auditService.js'
import { changePerson, deletePerson, findPeople, getOverview, getPerson, PEOPLE_FILTERS, readLog, signOutEverywhere } from '../services/adminPeopleService.js'
import { addByHand, addFromTmdb, choosePoster, FILM_FILTERS, findFilms, getFilm, getPosterChoices, hideFromYearList, lookUpFilms, mergeFilm, saveFilm } from '../services/adminFilmsService.js'
import { getDays, resetDay, swapFilm } from '../services/adminDayService.js'

const router = express.Router()
const text = (value, most = 80) => (typeof value === 'string' ? value.trim().slice(0, most) : '')
const page = (value) => (/^\d{1,4}$/.test(String(value ?? '')) ? Number(value) : 0)
const among = (value, known) => (known.includes(value) ? value : known[0])

/** Writes down what was done; never more about a person than their id. */
const log = (req, action, resourceType, resourceId, metadata = {}) =>
  writeAuditLog({ action: `admin.${action}`, resourceType, resourceId: resourceId === null ? null : String(resourceId), metadata: { ...metadata, ...(req.admin?.id ? { by: req.admin.id } : {}) }, requestId: req.requestId })

/** Who is signed in, for the page's first question. */
router.get('/me', (req, res) => res.json({ ok: true, via: req.admin?.via || 'key' }))
router.get('/overview', asyncHandler(async (_req, res) => res.json({ overview: await getOverview() })))
router.get('/log', asyncHandler(async (req, res) => res.json(await readLog(/^\d{1,15}$/.test(String(req.query.before)) ? Number(req.query.before) : null))))

// Ids go into the database's filters: one that can't exist is "not found", not a server error.
router.param('userId', (_req, _res, next, value) => next(z.string().uuid().safeParse(value).success ? undefined : new AppError('User not found', 404, 'NOT_FOUND')))

// ---- Members -------------------------------------------------------------------------------------------------------------
router.get('/people', asyncHandler(async (req, res) => res.json(await findPeople({ search: text(req.query.q), filter: among(req.query.filter, PEOPLE_FILTERS), page: page(req.query.page) }))))

router.get(
  '/people/:userId',
  asyncHandler(async (req, res) => {
    const person = await getPerson(req.params.userId)
    await log(req, 'person_view', 'user', req.params.userId)
    return res.json({ person })
  })
)

const personSchema = z
  .object({
    name: nameField.optional(),
    bio: z.string().trim().max(280).optional(),
    city: z.string().trim().max(80).optional(),
    country: z.union([z.string().trim().length(0), countryField]).optional(),
    age: z.number().int().min(18).max(100).nullable().optional(),
    hobbies: z.array(z.string().trim().min(1).max(40)).max(12).optional()
  })
  .refine((body) => Object.keys(body).length > 0, 'Nothing to change')

router.patch(
  '/people/:userId',
  validateBody(personSchema),
  asyncHandler(async (req, res) => {
    const { person, changed } = await changePerson(req.params.userId, req.body)
    if (changed.length) await log(req, 'person_edit', 'user', req.params.userId, { fields: changed })
    return res.json({ person })
  })
)

router.post(
  '/people/:userId/sign-out',
  asyncHandler(async (req, res) => {
    const person = await signOutEverywhere(req.params.userId)
    await log(req, 'person_sign_out', 'user', req.params.userId)
    return res.json({ person })
  })
)

router.delete(
  '/people/:userId',
  validateBody(z.object({ name: z.string().max(200), reason: z.string().trim().max(500).optional() })),
  asyncHandler(async (req, res) => {
    await deletePerson(req.params.userId, req.body.name)
    await log(req, 'person_delete', 'user', req.params.userId, { reason: req.body.reason || null })
    return res.json({ ok: true })
  })
)

// ---- Films ---------------------------------------------------------------------------------------------------------------
router.param('filmId', (req, _res, next, value) => {
  const id = Number(value)
  if (!filmIdField.safeParse(id).success) return next(new AppError('Film not found', 404, 'NOT_FOUND'))
  req.filmId = id
  next()
})

const names = z.array(z.string().trim().min(1).max(120)).max(20)
const filmFields = {
  title: z.string().trim().min(1).max(200),
  year: z.number().int().min(1880).max(2100),
  language: z.string().trim().max(40),
  genres: z.array(z.string().trim().min(1).max(30)).max(5),
  directors: names,
  actors: names,
  music: names,
  outOn: z.string().regex(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/, 'Write a date as 2027-04-14, 2027-04 or 2027')
}
// Null: back to what the automatic updates say.
const editSchema = z
  .object({ ...Object.fromEntries(Object.entries(filmFields).map(([key, field]) => [key, field.nullable().optional()])), names: names.nullable().optional(), daily: z.boolean().nullable().optional(), hidden: z.boolean().optional() })
  .refine((body) => Object.values(body).some((value) => value !== undefined), 'Nothing to change')

router.get('/films', asyncHandler(async (req, res) => res.json(await findFilms({ search: text(req.query.q, 100), filter: among(req.query.filter, FILM_FILTERS), page: page(req.query.page) }))))

router.get(
  '/films/lookup',
  asyncHandler(async (req, res) => {
    const title = text(req.query.q, 100)
    if (!title) throw new AppError('Type a title', 400, 'VALIDATION_ERROR')
    const year = /^(18|19|20)\d\d$/.test(String(req.query.year || '')) ? Number(req.query.year) : null
    const films = await lookUpFilms(title, year)
    return res.json({ films: films || [], ready: Boolean(films) })
  })
)

router.post(
  '/films',
  validateBody(
    z.union([
      z.object({ tmdbId: z.number().int().positive() }),
      z.object({
        title: filmFields.title, year: filmFields.year, language: filmFields.language.optional(), genres: filmFields.genres.optional(), directors: names.optional(), actors: names.optional(), music: names.optional(),
        outOn: filmFields.outOn.nullable().optional(), anyway: z.boolean().optional()
      })
    ])
  ),
  asyncHandler(async (req, res) => {
    const result = req.body.tmdbId ? await addFromTmdb(req.body.tmdbId) : await addByHand(req.body)
    if (result.added) await log(req, 'film_add', 'film', result.id, { from: req.body.tmdbId ? 'TMDB' : 'hand' })
    return res.status(result.added ? 201 : 200).json({ added: result.added, film: await getFilm(result.id) })
  })
)

router.get('/films/:filmId', asyncHandler(async (req, res) => res.json({ film: await getFilm(req.filmId) })))

router.patch(
  '/films/:filmId',
  validateBody(editSchema),
  asyncHandler(async (req, res) => {
    const film = await saveFilm(req.filmId, req.body)
    const { hidden, ...fields } = req.body
    if (Object.keys(fields).length) await log(req, 'film_edit', 'film', req.filmId, { title: film.title, fields: Object.keys(fields) })
    if (hidden !== undefined) await log(req, hidden ? 'film_hide' : 'film_show', 'film', req.filmId, { title: film.title })
    return res.json({ film })
  })
)

router.get(
  '/films/:filmId/posters',
  asyncHandler(async (req, res) => {
    const tmdbId = filmIdField.safeParse(Number(req.query.tmdb))
    return res.json(await getPosterChoices(req.filmId, { tmdbId: tmdbId.success ? tmdbId.data : null }))
  })
)

router.put(
  '/films/:filmId/poster',
  validateBody(z.object({ poster: z.union([z.literal('none'), z.string().url().max(600), z.null()]) })),
  asyncHandler(async (req, res) => {
    const film = await choosePoster(req.filmId, req.body.poster)
    await log(req, 'film_poster', 'film', req.filmId, { title: film.title, poster: film.posterKind })
    return res.json({ film })
  })
)

router.post(
  '/films/:filmId/merge',
  validateBody(z.object({ into: filmIdField })),
  asyncHandler(async (req, res) => {
    const before = await getFilm(req.filmId)
    const { into, moved } = await mergeFilm(req.filmId, req.body.into)
    await log(req, 'film_merge', 'film', into, { from: req.filmId, title: before.title, ...moved })
    return res.json({ film: await getFilm(into), moved })
  })
)

router.patch(
  '/films/:filmId/year-list',
  validateBody(z.object({ year: z.number().int().min(2020).max(2100), hidden: z.boolean() })),
  asyncHandler(async (req, res) => {
    const film = await hideFromYearList(req.filmId, req.body.year, req.body.hidden)
    await log(req, req.body.hidden ? 'year_list_hide' : 'year_list_show', 'film', req.filmId, { title: film.title, year: req.body.year })
    return res.json({ film })
  })
)

// ---- The day's ten -------------------------------------------------------------------------------------------------------
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
router.param('day', (_req, _res, next, value) => {
  let fine = false
  try {
    fine = isDay(value)
  } catch { /* 2027-13-40 is no date at all */ }
  return next(fine ? undefined : new AppError('Not a day', 404, 'NOT_FOUND'))
})

router.get('/days', asyncHandler(async (_req, res) => res.json({ days: await getDays() })))

router.post(
  '/days/:day/swap',
  validateBody(z.object({ out: filmIdField, in: filmIdField, label: z.string().trim().max(40).optional() })),
  asyncHandler(async (req, res) => {
    const { people } = await swapFilm(req.params.day, req.body.out, req.body.in, req.body.label)
    await log(req, 'day_swap', 'day', req.params.day, { out: req.body.out, in: req.body.in, people })
    return res.json({ people, days: await getDays() })
  })
)

router.delete(
  '/days/:day',
  asyncHandler(async (req, res) => {
    await resetDay(req.params.day)
    await log(req, 'day_reset', 'day', req.params.day)
    return res.json({ days: await getDays() })
  })
)

export default router
