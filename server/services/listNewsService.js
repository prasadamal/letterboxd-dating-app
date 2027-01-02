// "Kathanar is out. It's number 1 on your list": told once to whoever put a film on a list before it was out.
//
// Nothing starts this at a fixed time. Opening the lists, and the daily look of GitHub's "Backend keep-alive", ask whether it
// is time (`touchListNews`); the database lets one server have it, every six hours, and only by day in India, where nearly
// all members are: nobody is woken by a film.
import { env } from '../config/env.js'
import { supabase } from '../supabaseClient.js'
import { runInBackground } from '../lib/host.js'
import { mapLimit, selectAll, selectAllIn } from '../lib/paging.js'
import { comingFilms } from './comingService.js'
import { filmListsOn, isHere } from './filmListsService.js'
import { notifyUser } from './notificationService.js'

const JOB = 'list-news'
const EVERY_MINUTES = 6 * 60
const AGAIN_MINUTES = 30
const FILMS_A_RUN = 40

/** Between half past nine in the morning and half past eight in the evening in India. */
export const isDaytime = (now) => {
  const minutes = Math.floor(now / 60_000) % (24 * 60)
  return minutes >= 4 * 60 && minutes < 15 * 60
}

/**
 * `store`: claim, finish, waiting (films that lists wait for), takeOut (marks a film as out and says whose lists had been
 * waiting: nobody gets the same film twice, also when two servers look at once). `coming`: comingFilms. `tell`: notifyUser.
 */
export function createListNews({ store, coming, tell, now = Date.now, log = (message) => console.warn(message) }) {
  async function run() {
    if (!isDaytime(now()) || !(await store.claim())) return { status: 'not-now', told: 0 }
    const [films, isComing] = [await store.waiting(), await coming()]
    const out = films.filter((film) => !isComing(film))
    let told = 0
    for (const film of out.slice(0, FILMS_A_RUN)) {
      const lists = await store.takeOut(film.id)
      // Somebody with the film on three lists hears of it once.
      const owners = new Map()
      for (const list of lists) if (list.active && !owners.has(list.owner_id)) owners.set(list.owner_id, list)
      await mapLimit([...owners.values()], 4, async (list) => {
        const place = list.movie_ids.indexOf(film.id) + 1
        await tell(list.owner_id, 'list_film_out', { title: `${film.title} is out`, body: `It’s number ${place} on your list “${list.title}”.`, code: list.code })
        told += 1
      })
    }
    if (out.length <= FILMS_A_RUN) await store.finish()
    return { status: 'done', told }
  }
  return {
    store,
    run: () =>
      run().catch((error) => {
        log(`Telling about films that came out failed (${error?.code || error?.name || 'error'})`)
        return { status: 'failed', told: 0 }
      })
  }
}

export const listNews = createListNews({
  coming: comingFilms,
  tell: notifyUser,
  store: {
    claim: async () => {
      const { data, error } = await supabase.rpc('claim_film_news', { p_job: JOB, p_minutes: EVERY_MINUTES, p_again: AGAIN_MINUTES })
      if (error) throw error
      return data
    },
    finish: async () => {
      const { error } = await supabase.from('film_news_runs').update({ finished: true }).eq('job', JOB)
      if (error) throw error
    },
    waiting: async () => {
      const rows = await selectAll(() => supabase.from('film_list_waits').select('movie_id, list_id').is('out_at', null).order('movie_id').order('list_id'))
      const ids = [...new Set(rows.map((row) => row.movie_id))]
      return selectAllIn(ids, (part) => supabase.from('movies').select('id, title, year').in('id', part).order('id'))
    },
    takeOut: async (movieId) => {
      const { data, error } = await supabase.from('film_list_waits').update({ out_at: new Date().toISOString() }).eq('movie_id', movieId).is('out_at', null).select('list_id')
      if (error) throw error
      const lists = await selectAllIn((data || []).map((row) => row.list_id), (part) => supabase.from('film_lists').select('id, code, owner_id, title, movie_ids').in('id', part).order('id'))
      const owners = await selectAllIn([...new Set(lists.map((list) => list.owner_id))], (part) => supabase.from('users').select('id, deleted_at, is_active').in('id', part).order('id'))
      const here = new Set(owners.filter(isHere).map((owner) => owner.id))
      return lists.map((list) => ({ ...list, active: here.has(list.owner_id) }))
    }
  }
})

const enabled = env.NODE_ENV !== 'test'
let nextAsk = 0
/** When it is time, one server looks after its answer has gone out. */
export function touchListNews() {
  if (!enabled || !filmListsOn() || Date.now() < nextAsk) return
  nextAsk = Date.now() + AGAIN_MINUTES * 60_000
  runInBackground(listNews.run())
}
