// Lists of films that members make themselves ("Most awaited of 2027"): up to 20 films in their own order, under a title
// of their own. Their film friends see them on the People page, and so does whoever has the link. Off until FILM_LISTS=on.
import { supabase } from '../supabaseClient.js'
import { env } from '../config/env.js'
import { AppError } from '../middleware/errors.js'
import { containsBlockedContent } from '../lib/contentFilter.js'
import { selectAllIn } from '../lib/paging.js'
import { getBlockedUserIds } from '../safetyService.js'
import { newCode } from './challengeService.js'
import { comingFilms } from './comingService.js'
import { readCircle } from './friendsService.js'
import { filmsById } from './topFilmsService.js'

/** Generous for one member, small enough that nobody fills the database. */
export const LISTS_LIMIT = 20
export const LIST_FILMS = 20
export const LIST_TITLE = 60
/** How many of the friends' lists the People page gets, the newest first. */
export const FRIENDS_LISTS = 30
/** How long a list says "… is out" above its films. */
const OUT_FOR_MS = 14 * 24 * 60 * 60_000
const PREVIEW = 3

export const filmListsOn = () => env.FILM_LISTS === 'on'

const notFound = () => new AppError('This list isn’t there any more.', 404, 'NOT_FOUND')
/** An account that is open: not deleted, not suspended. */
export const isHere = (person) => Boolean(person) && !person.deleted_at && person.is_active !== false
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'A TwoTickets member'

export const listUrl = (code) => `${(env.SHARE_PUBLIC_URL || 'https://ariyoo.app/twotickets').replace(/\/$/, '')}/list/?code=${code}`

/** What someone typed, as it is stored: one line, no double spaces. */
export function listTitle(title) {
  const clean = String(title || '').replace(/\s+/g, ' ').trim()
  if (!clean) throw new AppError('Give your list a title.', 400, 'TITLE_REQUIRED')
  if (clean.length > LIST_TITLE) throw new AppError(`A title has up to ${LIST_TITLE} letters.`, 400, 'TITLE_TOO_LONG')
  if (containsBlockedContent(clean)) throw new AppError('Please use a different title.', 400, 'TITLE_BLOCKED')
  return clean
}

/** The films in the order given; refused when one is there twice or isn't a film of ours. And which of them aren't out. */
async function checkFilms(movieIds) {
  const ids = [...new Set(movieIds)]
  if (!ids.length) throw new AppError('Add a film first.', 400, 'NO_FILMS')
  if (ids.length !== movieIds.length) throw new AppError('A film can only be on a list once.', 400, 'FILM_TWICE')
  if (ids.length > LIST_FILMS) throw new AppError(`A list holds up to ${LIST_FILMS} films.`, 400, 'LIST_FULL')
  const [{ data, error }, coming] = await Promise.all([supabase.from('movies').select('id, year').in('id', ids), comingFilms()])
  if (error) throw error
  if ((data || []).length !== ids.length) throw new AppError('One of these films is no longer in our catalog. Take it out and try again.', 409, 'FILM_GONE')
  return { ids, waiting: data.filter((film) => coming(film)).map((film) => film.id) }
}

async function save(userId, code, { title, movieIds }, isNew) {
  const clean = listTitle(title)
  const { ids, waiting } = await checkFilms(movieIds)
  const { data, error } = await supabase.rpc('save_film_list', {
    p_owner: userId, p_code: code, p_title: clean, p_movie_ids: ids, p_waiting: waiting, p_new: isNew, p_most: LISTS_LIMIT
  })
  if (error) throw error
  return data
}

export async function createList(userId, body) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = newCode()
    const answer = await save(userId, code, body, true)
    if (answer === 'saved') return getList(code, userId)
    if (answer === 'full') throw new AppError(`You have ${LISTS_LIMIT} lists, which is the most there can be. Delete one to make another.`, 409, 'TOO_MANY_LISTS')
  }
  throw new AppError('Could not save the list. Try again.', 500, 'LIST_FAILED')
}

export async function changeList(userId, code, body) {
  if ((await save(userId, code, body, false)) !== 'saved') throw notFound()
  return getList(code, userId)
}

/** Idempotent, and says nothing about a list that is somebody else's. */
export async function deleteList(userId, code) {
  const { error } = await supabase.from('film_lists').delete().eq('code', code).eq('owner_id', userId)
  if (error) throw error
  return { ok: true }
}

const LIST_COLUMNS = 'id, code, owner_id, title, movie_ids, updated_at'

/** The People page's row: the member's own lists, and their film friends' newest, each with its first films. */
export async function listsFor(userId) {
  const [circle, blocked] = await readCircle(userId)
  const friendIds = circle.friends.filter((id) => !blocked.has(id))
  const [own, theirs, people] = await Promise.all([
    supabase.from('film_lists').select(LIST_COLUMNS).eq('owner_id', userId).order('updated_at', { ascending: false }).limit(LISTS_LIMIT),
    selectAllIn(friendIds, (part) => supabase.from('film_lists').select(LIST_COLUMNS).in('owner_id', part).order('updated_at', { ascending: false }).order('id')),
    selectAllIn(friendIds, (part) => supabase.from('users').select('id, display_name, deleted_at, is_active').in('id', part).order('id'))
  ])
  if (own.error) throw own.error
  const names = new Map(people.filter(isHere).map((person) => [person.id, firstName(person.display_name)]))
  const friends = theirs
    .filter((list) => names.has(list.owner_id))
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
    .slice(0, FRIENDS_LISTS)
  const mine = own.data || []
  const films = await filmsById([...new Set([...mine, ...friends].flatMap((list) => list.movie_ids.slice(0, PREVIEW)))])
  const card = (list, by) => ({
    code: list.code,
    title: list.title,
    by,
    count: list.movie_ids.length,
    films: list.movie_ids.slice(0, PREVIEW).map((id) => films.get(id)).filter(Boolean)
  })
  return { mine: mine.map((list) => card(list, null)), friends: friends.map((list) => card(list, names.get(list.owner_id))) }
}

/**
 * One list, for whoever has its code: the owner, a friend, or somebody who was sent the link (`viewerId` null when not signed
 * in). Nobody who blocked the other one, or was blocked, sees it.
 */
export async function getList(code, viewerId = null, now = Date.now()) {
  const { data: list, error } = await supabase.from('film_lists').select(LIST_COLUMNS).eq('code', code).maybeSingle()
  if (error) throw error
  if (!list) throw notFound()
  const mine = list.owner_id === viewerId
  const [owner, blocked, waits, films, coming] = await Promise.all([
    supabase.from('users').select('id, display_name, deleted_at, is_active').eq('id', list.owner_id).maybeSingle(),
    viewerId && !mine ? getBlockedUserIds(viewerId) : new Set(),
    mine ? supabase.from('film_list_waits').select('movie_id, out_at').eq('list_id', list.id).not('out_at', 'is', null) : { data: [], error: null },
    filmsById(list.movie_ids),
    comingFilms()
  ])
  if (owner.error || waits.error) throw owner.error || waits.error
  if (!isHere(owner.data) || blocked.has(list.owner_id)) throw notFound()
  const out = new Set(waits.data.filter((wait) => now - Date.parse(wait.out_at) < OUT_FOR_MS).map((wait) => wait.movie_id))
  return {
    code: list.code,
    url: listUrl(list.code),
    title: list.title,
    by: firstName(owner.data.display_name),
    mine,
    // For "Report": only somebody signed in can, and only about somebody else.
    ...(viewerId && !mine ? { ownerId: list.owner_id } : {}),
    films: list.movie_ids
      .map((id) => films.get(id))
      .filter(Boolean)
      .map((film) => {
        const upcoming = coming(film)
        return { ...film, ...(upcoming ? { upcoming } : {}), ...(out.has(film.id) ? { justOut: true } : {}) }
      })
  }
}
