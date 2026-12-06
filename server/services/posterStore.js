import { supabase } from '../supabaseClient.js'

// Poster links found through OMDb, one row per IMDb id (migration 20261206120000_film_posters.sql).
export const posterStore = {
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
