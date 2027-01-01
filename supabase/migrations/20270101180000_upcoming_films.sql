-- Films that aren't out yet, and who makes them (services/comingService.js, services/filmNewsService.js). The API looks for
-- newly announced films by itself and keeps their name, date, cast and crew up to date. Nobody's data: only films.

-- What the source last said about a film that wasn't out when it was added. The films we list ourselves have a date of
-- their own in data/upcomingFilms.js, so the source's first word doesn't replace it; what it changes later does.
CREATE TABLE IF NOT EXISTS public.upcoming_films (
  movie_id integer PRIMARY KEY REFERENCES public.movies(id) ON DELETE CASCADE,
  -- As exactly as it is known: a day (2027-04-14), a month (2027-05) or a year (2027). Null: announced, no date yet.
  out_on text CHECK (out_on ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'),
  title text,
  -- The source has changed the date since we first looked.
  moved boolean NOT NULL DEFAULT false
);
ALTER TABLE public.upcoming_films ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.upcoming_films FROM anon, authenticated;

-- Who makes a film, best known or first named first. Films without a row have what data/wikidataFacts.json says.
CREATE TABLE IF NOT EXISTS public.film_credits (
  movie_id integer PRIMARY KEY REFERENCES public.movies(id) ON DELETE CASCADE,
  directors text[] NOT NULL DEFAULT '{}',
  actors text[] NOT NULL DEFAULT '{}',
  music text[] NOT NULL DEFAULT '{}',
  checked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.film_credits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.film_credits FROM anon, authenticated;

-- When the API last looked, so that of many servers only one does, and whether it got through everything.
CREATE TABLE IF NOT EXISTS public.film_news_runs (
  job text PRIMARY KEY CHECK (char_length(job) BETWEEN 1 AND 40),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished boolean NOT NULL DEFAULT false,
  -- The announced films (Wikidata ids) as last read, for the rounds after.
  listed text[] NOT NULL DEFAULT '{}',
  listed_at timestamptz
);
ALTER TABLE public.film_news_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.film_news_runs FROM anon, authenticated;

-- True for the one caller that may do this job now; nobody else gets it for the next p_minutes, or p_again minutes when the
-- caller before didn't get through (it says so by setting `finished`; one that was stopped halfway never does).
CREATE OR REPLACE FUNCTION public.claim_film_news(p_job text, p_minutes integer, p_again integer)
RETURNS boolean
LANGUAGE sql
SET search_path = public
AS $$
  WITH mine AS (
    INSERT INTO public.film_news_runs AS run (job) VALUES (p_job)
    ON CONFLICT (job) DO UPDATE SET started_at = now(), finished = false
      WHERE run.started_at <= now() - make_interval(mins => greatest(CASE WHEN run.finished THEN p_minutes ELSE p_again END, 1))
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM mine);
$$;
REVOKE ALL ON FUNCTION public.claim_film_news(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_film_news(text, integer, integer) TO service_role;

-- The films to read again, the most pressing first, and how many there are in all: never read; not out yet, or out for
-- less than 90 days (every two days); any other (every 90 days). Only films known at the source.
CREATE OR REPLACE FUNCTION public.film_news_due(p_limit integer)
RETURNS TABLE (qid text, waiting bigint)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT m.wikidata_id, count(*) OVER ()
  FROM public.movies m
  LEFT JOIN public.upcoming_films u ON u.movie_id = m.id
  LEFT JOIN public.film_credits c ON c.movie_id = m.id
  WHERE m.wikidata_id IS NOT NULL
    AND (
      c.movie_id IS NULL
      OR c.checked_at < now() - interval '90 days'
      OR (
        c.checked_at < now() - interval '2 days'
        AND u.movie_id IS NOT NULL
        AND (u.out_on IS NULL OR left(u.out_on || '-99-99', 10) >= to_char(now() - interval '90 days', 'YYYY-MM-DD'))
      )
    )
  ORDER BY (u.movie_id IS NOT NULL) DESC, c.checked_at NULLS FIRST, m.popularity DESC, m.id
  LIMIT least(greatest(p_limit, 1), 500);
$$;
REVOKE ALL ON FUNCTION public.film_news_due(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.film_news_due(integer) TO service_role;

-- Stores what the source says about films (at most 25), new ones included, and returns each one's movie id. Each film is as
-- import_wikidata_films takes it, and has: source_title; coming (true while it isn't out); out_on (may be null); and, when
-- they were read, directors, actors and music.
CREATE OR REPLACE FUNCTION public.store_film_news(films jsonb)
RETURNS TABLE (movie_id integer, qid text)
LANGUAGE plpgsql
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  film jsonb;
  stored record;
  before public.upcoming_films%ROWTYPE;
  said_title text;
  said_on text;
  changed boolean;
BEGIN
  IF jsonb_typeof(films) IS DISTINCT FROM 'array' OR jsonb_array_length(films) > 25 THEN
    RAISE EXCEPTION 'store_film_news expects an array of at most 25 films';
  END IF;

  FOR film IN SELECT value FROM jsonb_array_elements(films) LOOP
    SELECT i.movie_id, i.qid INTO stored FROM public.import_wikidata_films(jsonb_build_array(film)) i;
    IF NOT FOUND OR stored.movie_id IS NULL THEN
      CONTINUE;
    END IF;
    said_title := nullif(left(film->>'source_title', 200), '');
    said_on := nullif(film->>'out_on', '');

    -- A film we added knows more with time: what was empty is filled, what was there stays.
    UPDATE public.movies m SET
      genres = CASE WHEN cardinality(m.genres) = 0 THEN ARRAY(SELECT jsonb_array_elements_text(coalesce(film->'genres', '[]'::jsonb))) ELSE m.genres END,
      origin_language = CASE WHEN m.origin_language = '' THEN coalesce(film->>'origin_language', '') ELSE m.origin_language END,
      imdb_id = coalesce(m.imdb_id, film->>'imdb_id'),
      popularity = greatest(m.popularity, least(greatest(coalesce((film->>'popularity')::integer, 10), 1), 60)),
      search_terms = coalesce(nullif(left(film->>'search_terms', 2000), ''), m.search_terms)
    WHERE m.id = stored.movie_id AND m.source = 'wikidata';

    SELECT * INTO before FROM public.upcoming_films u WHERE u.movie_id = stored.movie_id;
    IF FOUND OR coalesce((film->>'coming')::boolean, false) THEN
      changed := before.movie_id IS NOT NULL AND before.out_on IS DISTINCT FROM said_on;
      INSERT INTO public.upcoming_films AS u (movie_id, out_on, title)
      VALUES (stored.movie_id, said_on, said_title)
      ON CONFLICT (movie_id) DO UPDATE SET
        out_on = excluded.out_on,
        title = coalesce(excluded.title, u.title),
        moved = u.moved OR changed;

      -- Renamed ("L368" gets its real name), or put off to another year. Not at the first look: our own films have our words.
      UPDATE public.movies m SET
        title = CASE WHEN before.title IS NOT NULL AND said_title IS NOT NULL AND before.title <> said_title THEN said_title ELSE m.title END,
        -- Found under its old name too.
        search_terms = left(array_to_string(ARRAY(
          SELECT name FROM unnest(string_to_array(concat_ws(' | ', m.search_terms, lower(said_title), lower(before.title)), ' | ')) WITH ORDINALITY AS names(name, place)
          GROUP BY name ORDER BY min(place)), ' | '), 2000),
        year = CASE WHEN said_on IS NOT NULL AND (changed OR m.source = 'wikidata') THEN left(said_on, 4)::integer ELSE m.year END
      WHERE m.id = stored.movie_id
        AND ((before.title IS NOT NULL AND said_title IS NOT NULL AND before.title <> said_title)
          OR (said_on IS NOT NULL AND (changed OR m.source = 'wikidata') AND m.year <> left(said_on, 4)::integer));
    END IF;

    IF film ? 'actors' THEN
      -- Nobody named there any more: a slip at the source, so what we have stays.
      INSERT INTO public.film_credits AS c (movie_id, directors, actors, music)
      VALUES (
        stored.movie_id,
        ARRAY(SELECT jsonb_array_elements_text(coalesce(film->'directors', '[]'::jsonb))),
        ARRAY(SELECT jsonb_array_elements_text(film->'actors')),
        ARRAY(SELECT jsonb_array_elements_text(coalesce(film->'music', '[]'::jsonb)))
      )
      ON CONFLICT (movie_id) DO UPDATE SET
        directors = CASE WHEN cardinality(excluded.directors) = 0 THEN c.directors ELSE excluded.directors END,
        actors = CASE WHEN cardinality(excluded.actors) = 0 THEN c.actors ELSE excluded.actors END,
        music = CASE WHEN cardinality(excluded.music) = 0 THEN c.music ELSE excluded.music END,
        checked_at = now();
    END IF;

    movie_id := stored.movie_id;
    qid := stored.qid;
    RETURN NEXT;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.store_film_news(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.store_film_news(jsonb) TO service_role;

-- What was on the source's lists but is no film we can store (a series, an item without a name): asked about again after 30 days.
CREATE TABLE IF NOT EXISTS public.film_news_skipped (
  qid text PRIMARY KEY CHECK (qid ~ '^Q[0-9]{1,12}$'),
  skipped_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.film_news_skipped ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.film_news_skipped FROM anon, authenticated;

-- Of these films (Wikidata ids), the ones we don't have and may look at now, in the order given.
CREATE OR REPLACE FUNCTION public.film_news_missing(qids text[])
RETURNS SETOF text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT asked.qid FROM unnest(qids) WITH ORDINALITY AS asked(qid, place)
  WHERE NOT EXISTS (SELECT 1 FROM public.movies m WHERE m.wikidata_id = asked.qid)
    AND NOT EXISTS (SELECT 1 FROM public.film_news_skipped s WHERE s.qid = asked.qid AND s.skipped_at > now() - interval '30 days')
  ORDER BY asked.place;
$$;
REVOKE ALL ON FUNCTION public.film_news_missing(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.film_news_missing(text[]) TO service_role;

-- Nothing came of these. A film we have stays as it is and is asked about again with the others.
CREATE OR REPLACE FUNCTION public.skip_film_news(qids text[])
RETURNS void
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO public.film_credits (movie_id)
  SELECT m.id FROM public.movies m WHERE m.wikidata_id = ANY (qids)
  ON CONFLICT (movie_id) DO UPDATE SET checked_at = now();
  INSERT INTO public.film_news_skipped (qid)
  SELECT DISTINCT asked.qid FROM unnest(qids) AS asked(qid)
  WHERE asked.qid ~ '^Q[0-9]{1,12}$' AND NOT EXISTS (SELECT 1 FROM public.movies m WHERE m.wikidata_id = asked.qid)
  ON CONFLICT (qid) DO UPDATE SET skipped_at = now();
$$;
REVOKE ALL ON FUNCTION public.skip_film_news(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.skip_film_news(text[]) TO service_role;
