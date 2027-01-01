-- "My top 10 of 2026": a film somebody adds by hand is there for the next person too, in the game and in Explore.
-- Only films that were checked get here (title and year, against Wikidata or IMDb's data; services/yearListService.js):
-- what people typed is never stored, and neither is who added a film.

-- Films Wikidata doesn't know yet, found in IMDb's data (lib/films/omdbFilms.js).
ALTER TABLE public.movies DROP CONSTRAINT IF EXISTS movies_source_check;
ALTER TABLE public.movies ADD CONSTRAINT movies_source_check CHECK (source IN ('catalog', 'wikidata', 'imdb'));
CREATE INDEX IF NOT EXISTS movies_imdb_id_idx ON public.movies (imdb_id) WHERE imdb_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.year_list_films (
  year integer NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  movie_id integer NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
  -- How often people added it. 0: a film shown at a festival the year before, in cinemas this year, that nobody added yet.
  times integer NOT NULL DEFAULT 0 CHECK (times >= 0),
  -- Set by hand to take a film off the list for everybody.
  hidden boolean NOT NULL DEFAULT false,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (year, movie_id)
);
ALTER TABLE public.year_list_films ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.year_list_films FROM anon, authenticated;

-- One more person added this film. Returns how often that was, or null when it isn't a film of that year.
CREATE OR REPLACE FUNCTION public.add_year_list_film(p_year integer, p_movie_id integer)
RETURNS integer
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO public.year_list_films AS list (year, movie_id, times)
  SELECT p_year, m.id, 1 FROM public.movies m
  WHERE m.id = p_movie_id
    AND (m.year = p_year OR EXISTS (SELECT 1 FROM public.year_list_films y WHERE y.year = p_year AND y.movie_id = m.id))
  ON CONFLICT (year, movie_id) DO UPDATE SET times = least(list.times + 1, 1000000)
  RETURNING list.times;
$$;
REVOKE ALL ON FUNCTION public.add_year_list_film(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_year_list_film(integer, integer) TO service_role;

-- Stores a film found by its IMDb id and returns its movie id. One we have (by that id, or by title, year and language
-- without an id yet) is reused. Two people adding the same film at once end with one row.
CREATE OR REPLACE FUNCTION public.import_imdb_film(film jsonb)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  imdb text := film->>'imdb_id';
  language text := coalesce(film->>'origin_language', '');
  found_id integer;
BEGIN
  IF imdb IS NULL OR imdb !~ '^tt[0-9]{5,10}$' OR coalesce(film->>'title', '') = '' OR (film->>'year') IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('import_imdb_film'), hashtext(imdb));

  SELECT m.id INTO found_id FROM public.movies m WHERE m.imdb_id = imdb ORDER BY m.id LIMIT 1;
  IF found_id IS NOT NULL THEN
    RETURN found_id;
  END IF;

  UPDATE public.movies m SET imdb_id = imdb
  WHERE m.id = (
    SELECT c.id FROM public.movies c
    WHERE c.imdb_id IS NULL AND lower(c.title) = lower(film->>'title') AND c.year = (film->>'year')::integer
      AND (c.origin_language = language OR c.origin_language = '' OR language = '')
    ORDER BY c.id LIMIT 1
  )
  RETURNING m.id INTO found_id;
  IF found_id IS NOT NULL THEN
    RETURN found_id;
  END IF;

  INSERT INTO public.movies (id, title, year, genres, popularity, in_deck, origin_language, tags, imdb_id, source)
  VALUES (
    nextval('public.movies_imported_id_seq'),
    left(film->>'title', 200),
    (film->>'year')::integer,
    ARRAY(SELECT jsonb_array_elements_text(coalesce(film->'genres', '[]'::jsonb))),
    least(greatest(coalesce((film->>'popularity')::integer, 10), 1), 60),
    false,
    language,
    '{}',
    imdb,
    'imdb'
  )
  RETURNING id INTO found_id;
  RETURN found_id;
END;
$$;
REVOKE ALL ON FUNCTION public.import_imdb_film(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_imdb_film(jsonb) TO service_role;

-- As before (20261203120000_wikidata_film_lookup.sql), and a film we have under the same IMDb id gets the Wikidata id
-- instead of a second row, whatever Wikidata calls it.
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
        WHERE c.wikidata_id IS NULL AND (
          c.imdb_id = film->>'imdb_id'
          OR (c.source = 'catalog' AND lower(c.title) = lower(film->>'title') AND c.year = (film->>'year')::integer)
        )
        ORDER BY (c.imdb_id IS NOT DISTINCT FROM film->>'imdb_id' AND c.imdb_id IS NOT NULL) DESC, c.id LIMIT 1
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
