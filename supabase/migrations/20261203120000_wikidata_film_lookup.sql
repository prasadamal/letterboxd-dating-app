-- Films on demand from Wikidata (CC0). The catalog stays the first place every search looks; when a
-- search finds too few films, the API asks Wikidata once and stores what it finds here, so the next
-- search for those films never leaves the database. Imported films never join the daily deck.

ALTER TABLE public.movies ADD COLUMN IF NOT EXISTS wikidata_id text;
ALTER TABLE public.movies ADD COLUMN IF NOT EXISTS imdb_id text;
-- Every name of the film (all scripts, lowercased, plus accent-free variants); the search looks here.
ALTER TABLE public.movies ADD COLUMN IF NOT EXISTS search_terms text;
ALTER TABLE public.movies ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'catalog';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'movies_source_check') THEN
    ALTER TABLE public.movies ADD CONSTRAINT movies_source_check CHECK (source IN ('catalog', 'wikidata'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'movies_wikidata_id_format') THEN
    ALTER TABLE public.movies ADD CONSTRAINT movies_wikidata_id_format CHECK (wikidata_id IS NULL OR wikidata_id ~ '^Q[0-9]{1,12}$');
  END IF;
END $$;

-- One row per Wikidata film; NULLs (catalog films not linked yet) are allowed many times.
CREATE UNIQUE INDEX IF NOT EXISTS movies_wikidata_id_key ON public.movies (wikidata_id);

UPDATE public.movies SET search_terms = lower(title) WHERE search_terms IS NULL;

-- Rows written without names (catalog seeding) are searchable by their title.
CREATE OR REPLACE FUNCTION public.movies_default_search_terms()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.search_terms IS NULL OR NEW.search_terms = '' THEN
    NEW.search_terms := lower(NEW.title);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS movies_default_search_terms ON public.movies;
CREATE TRIGGER movies_default_search_terms BEFORE INSERT OR UPDATE ON public.movies
FOR EACH ROW EXECUTE FUNCTION public.movies_default_search_terms();
REVOKE ALL ON FUNCTION public.movies_default_search_terms() FROM PUBLIC, anon, authenticated;

-- Imported films are numbered from one million so they never collide with catalog ids.
CREATE SEQUENCE IF NOT EXISTS public.movies_imported_id_seq START WITH 1000000;

-- Searches already sent to Wikidata. A search is sent at most once per refresh period (set by the API).
CREATE TABLE IF NOT EXISTS public.movie_search_lookups (
  term text PRIMARY KEY CHECK (char_length(term) BETWEEN 1 AND 60),
  found integer NOT NULL DEFAULT 0 CHECK (found >= 0),
  looked_up_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.movie_search_lookups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.movie_search_lookups FROM anon, authenticated;

-- Stores Wikidata films in one transaction and returns each one's movie id. A film already stored
-- (same Wikidata id) is reused; a catalog film with the same title and year gets the Wikidata id
-- instead of a duplicate row. Concurrent imports of the same film end with a single row.
CREATE OR REPLACE FUNCTION public.import_wikidata_films(films jsonb)
RETURNS TABLE (movie_id integer, qid text)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  film jsonb;
  found_id integer;
  film_qid text;
BEGIN
  IF jsonb_typeof(films) IS DISTINCT FROM 'array' OR jsonb_array_length(films) > 25 THEN
    RAISE EXCEPTION 'import_wikidata_films expects an array of at most 25 films';
  END IF;

  FOR film IN SELECT value FROM jsonb_array_elements(films) LOOP
    film_qid := film->>'wikidata_id';
    IF film_qid IS NULL OR film_qid !~ '^Q[0-9]{1,12}$' OR coalesce(film->>'title', '') = '' OR (film->>'year') IS NULL THEN
      CONTINUE;
    END IF;

    SELECT m.id INTO found_id FROM public.movies m WHERE m.wikidata_id = film_qid;

    IF found_id IS NULL THEN
      UPDATE public.movies m
      SET wikidata_id = film_qid,
          imdb_id = coalesce(m.imdb_id, film->>'imdb_id'),
          search_terms = left(concat_ws(' | ', m.search_terms, film->>'search_terms'), 2000)
      WHERE m.id = (
        SELECT c.id FROM public.movies c
        WHERE c.wikidata_id IS NULL AND c.source = 'catalog'
          AND lower(c.title) = lower(film->>'title') AND c.year = (film->>'year')::integer
        ORDER BY c.id LIMIT 1
      ) AND m.wikidata_id IS NULL
      RETURNING m.id INTO found_id;
    END IF;

    IF found_id IS NULL THEN
      INSERT INTO public.movies (id, title, year, genres, popularity, in_deck, origin_language, tags, wikidata_id, imdb_id, search_terms, source)
      VALUES (
        nextval('public.movies_imported_id_seq'),
        left(film->>'title', 200),
        (film->>'year')::integer,
        ARRAY(SELECT jsonb_array_elements_text(coalesce(film->'genres', '[]'::jsonb))),
        least(greatest(coalesce((film->>'popularity')::integer, 10), 1), 60),
        false,
        coalesce(film->>'origin_language', ''), -- NOT NULL column; the apps hide an empty language
        '{}',
        film_qid,
        film->>'imdb_id',
        left(coalesce(film->>'search_terms', lower(film->>'title')), 2000),
        'wikidata'
      )
      ON CONFLICT (wikidata_id) DO NOTHING
      RETURNING id INTO found_id;

      IF found_id IS NULL THEN
        SELECT m.id INTO found_id FROM public.movies m WHERE m.wikidata_id = film_qid;
      END IF;
    END IF;

    movie_id := found_id;
    qid := film_qid;
    RETURN NEXT;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.import_wikidata_films(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_wikidata_films(jsonb) TO service_role;
