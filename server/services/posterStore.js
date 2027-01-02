import { supabase } from '../supabaseClient.js'

// Poster links found through TMDB and OMDb, one row per film: by its IMDb id, or by "f" and our own number when it has none
// (migrations 20261206120000_film_posters.sql and 20270102100000_posters_by_name.sql).
export const posterStore = {
  /** What a film without an IMDb id is looked up by. */
  async film(id) {
    const { data, error } = await supabase.from('movies').select('title, year, origin_language, search_terms').eq('id', id).maybeSingle()
    if (error) throw error
    return data
  },
  /** The address chosen for a film in the admin app, or null. */
  async chosen(id) {
    const { data, error } = await supabase.from('film_edits').select('poster').eq('movie_id', id).maybeSingle()
    if (error) throw error
    return data?.poster || null
  },
  async get(imdbId) {
    const { data, error } = await supabase.from('film_posters').select('source_url, checked_at').eq('imdb_id', imdbId).maybeSingle()
    if (error) throw error
    return data
  },
  async put(imdbId, sourceUrl, checkedAt = new Date()) {
    const { error } = await supabase
      .from('film_posters')
      .upsert({ imdb_id: imdbId, source_url: sourceUrl, checked_at: checkedAt.toISOString() }, { onConflict: 'imdb_id' })
    if (error) throw error
  }
}
