-- OMDb posters (server/lib/films/omdbPosters.js): each film's poster link, looked up once from the OMDb API by
-- IMDb id and kept, so the free key's 1,000 requests a day are spent only on films not looked up before.
-- source_url NULL means OMDb had no poster when last checked (asked again after 30 days).
CREATE TABLE IF NOT EXISTS public.film_posters (
  imdb_id text PRIMARY KEY CHECK (imdb_id ~ '^tt[0-9]{5,10}$'),
  source_url text,
  checked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.film_posters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.film_posters FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.film_posters TO service_role;
