-- Posters of films without an IMDb id (most announced Indian films): looked up by name at TMDB (server/lib/films/tmdbPosters.js)
-- and kept under "f" and our own number for the film. Before this the table only took IMDb ids.
ALTER TABLE public.film_posters DROP CONSTRAINT IF EXISTS film_posters_imdb_id_check;
ALTER TABLE public.film_posters ADD CONSTRAINT film_posters_imdb_id_check CHECK (imdb_id ~ '^(tt[0-9]{5,10}|f[0-9]{1,9})$');
COMMENT ON COLUMN public.film_posters.imdb_id IS 'IMDb id, or f and movies.id for a film without one';
-- The films nobody had a poster for: asked about again at once, now at TMDB too, and not only after three days.
DELETE FROM public.film_posters WHERE source_url IS NULL;
