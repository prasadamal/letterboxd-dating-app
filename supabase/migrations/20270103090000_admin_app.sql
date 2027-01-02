-- The admin web app (ariyoo.app/control): find a member, repair a film, choose its poster, swap one of the day's ten.
-- Everything here is for the API's service role only; who may use it is checked there (server/middleware/admin.js).

-- ---------------------------------------------------------------------------------------------------------------------
-- What the owner set for a film by hand. It wins over every automatic update (Wikidata, TMDB, the catalog files), now and
-- later: the triggers below put it back whoever writes to the film.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.film_edits (
  movie_id integer PRIMARY KEY REFERENCES public.movies(id) ON DELETE CASCADE,
  -- Only what was set: title, year, genres[], language, names[], daily (may be one of the day's ten), directors[], actors[],
  -- music[], out_on.
  fields jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(fields) = 'object'),
  -- The same facts as they were before the first change, to go back to. The catalog's own facts hang on title and year.
  first jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(first) = 'object'),
  -- Null: found automatically. 'none': the poster the apps draw themselves. Otherwise the picture's address.
  poster text CHECK (poster = 'none' OR poster ~ '^https://'),
  -- Goes up with each choice: phones keep a picture for a month, and ask again when its address changes.
  poster_version integer NOT NULL DEFAULT 0,
  poster_checked_at timestamptz,
  -- In no search, list or daily ten any more. Whoever rated or logged it keeps that.
  hidden boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.film_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.film_edits FROM anon, authenticated;

-- Ids at Wikidata and IMDb of a film that was in the list twice: they now mean the one that stayed.
CREATE TABLE IF NOT EXISTS public.film_aliases (
  key text PRIMARY KEY CHECK (key ~ '^(Q[0-9]{1,12}|tt[0-9]{5,10})$'),
  movie_id integer NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS film_aliases_movie_id_idx ON public.film_aliases (movie_id);
ALTER TABLE public.film_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.film_aliases FROM anon, authenticated;

-- A film the owner adds by hand is 'owner'.
ALTER TABLE public.movies DROP CONSTRAINT IF EXISTS movies_source_check;
ALTER TABLE public.movies ADD CONSTRAINT movies_source_check CHECK (source IN ('catalog', 'wikidata', 'imdb', 'owner'));

CREATE OR REPLACE FUNCTION public.jsonb_texts(list jsonb)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT ARRAY(SELECT value FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(list) = 'array' THEN list ELSE '[]'::jsonb END) WITH ORDINALITY AS t(value, place) ORDER BY place);
$$;
REVOKE ALL ON FUNCTION public.jsonb_texts(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.jsonb_texts(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.movies_keep_edits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  f jsonb;
BEGIN
  SELECT e.fields INTO f FROM public.film_edits e WHERE e.movie_id = NEW.id;
  IF f IS NULL OR f = '{}'::jsonb THEN
    RETURN NEW;
  END IF;
  IF f ? 'title' THEN NEW.title := f->>'title'; END IF;
  IF f ? 'year' THEN NEW.year := (f->>'year')::integer; END IF;
  IF f ? 'genres' THEN NEW.genres := jsonb_texts(f->'genres'); END IF;
  IF f ? 'language' THEN NEW.origin_language := f->>'language'; END IF;
  IF f ? 'daily' THEN NEW.in_deck := (f->>'daily')::boolean; END IF;
  -- Found by its title and its other names, and still by every name it had.
  IF f ? 'title' OR f ? 'names' THEN
    NEW.search_terms := left(array_to_string(ARRAY(
      SELECT name FROM unnest(string_to_array(coalesce(NEW.search_terms, ''), ' | ') || lower(NEW.title) || ARRAY(SELECT lower(n) FROM unnest(jsonb_texts(f->'names')) n)) WITH ORDINALITY AS names(name, place)
      WHERE name <> '' GROUP BY name ORDER BY min(place)), ' | '), 2000);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.movies_keep_edits() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS movies_keep_edits ON public.movies;
CREATE TRIGGER movies_keep_edits BEFORE INSERT OR UPDATE ON public.movies
FOR EACH ROW EXECUTE FUNCTION public.movies_keep_edits();

CREATE OR REPLACE FUNCTION public.film_credits_keep_edits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  f jsonb;
BEGIN
  SELECT e.fields INTO f FROM public.film_edits e WHERE e.movie_id = NEW.movie_id;
  IF f ? 'directors' THEN NEW.directors := jsonb_texts(f->'directors'); END IF;
  IF f ? 'actors' THEN NEW.actors := jsonb_texts(f->'actors'); END IF;
  IF f ? 'music' THEN NEW.music := jsonb_texts(f->'music'); END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.film_credits_keep_edits() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS film_credits_keep_edits ON public.film_credits;
CREATE TRIGGER film_credits_keep_edits BEFORE INSERT OR UPDATE ON public.film_credits
FOR EACH ROW EXECUTE FUNCTION public.film_credits_keep_edits();

CREATE OR REPLACE FUNCTION public.upcoming_films_keep_edits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  f jsonb;
BEGIN
  SELECT e.fields INTO f FROM public.film_edits e WHERE e.movie_id = NEW.movie_id;
  IF f ? 'out_on' THEN
    NEW.out_on := f->>'out_on';
    NEW.moved := true; -- wins over the date in data/upcomingFilms.js (services/comingService.js)
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.upcoming_films_keep_edits() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS upcoming_films_keep_edits ON public.upcoming_films;
CREATE TRIGGER upcoming_films_keep_edits BEFORE INSERT OR UPDATE ON public.upcoming_films
FOR EACH ROW EXECUTE FUNCTION public.upcoming_films_keep_edits();

-- Saves what the owner changed. p_fields: a value sets it, null gives that one back to the automatic updates, as it was
-- before the first change; what isn't named stays. p_hidden: null leaves it.
CREATE OR REPLACE FUNCTION public.save_film_edits(p_movie_id integer, p_fields jsonb, p_hidden boolean DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  film public.movies%ROWTYPE;
  before public.film_edits%ROWTYPE;
  given jsonb := coalesce(p_fields, '{}'::jsonb);
  back text[];
  was jsonb;
BEGIN
  SELECT * INTO film FROM public.movies m WHERE m.id = p_movie_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such film' USING errcode = 'P0002';
  END IF;
  INSERT INTO public.film_edits (movie_id, first)
  SELECT film.id, jsonb_build_object(
      'title', film.title, 'year', film.year, 'genres', to_jsonb(film.genres), 'language', film.origin_language, 'daily', film.in_deck,
      'names', '[]'::jsonb, 'directors', to_jsonb(c.directors), 'actors', to_jsonb(c.actors), 'music', to_jsonb(c.music), 'out_on', u.out_on)
  FROM (SELECT 1) one
  LEFT JOIN public.film_credits c ON c.movie_id = film.id
  LEFT JOIN public.upcoming_films u ON u.movie_id = film.id
  ON CONFLICT (movie_id) DO NOTHING;
  SELECT * INTO before FROM public.film_edits e WHERE e.movie_id = film.id FOR UPDATE;
  was := before.first;
  back := ARRAY(SELECT key FROM jsonb_each(given) WHERE jsonb_typeof(value) = 'null' AND before.fields ? key);

  UPDATE public.film_edits e SET
    fields = jsonb_strip_nulls(e.fields || given),
    hidden = coalesce(p_hidden, e.hidden),
    updated_at = now()
  WHERE e.movie_id = film.id;

  -- The triggers write the owner's values over these; what was given back gets the first one again.
  UPDATE public.movies m SET
    title = CASE WHEN 'title' = ANY (back) THEN was->>'title' ELSE m.title END,
    year = CASE WHEN 'year' = ANY (back) THEN (was->>'year')::integer ELSE m.year END,
    genres = CASE WHEN 'genres' = ANY (back) THEN jsonb_texts(was->'genres') ELSE m.genres END,
    origin_language = CASE WHEN 'language' = ANY (back) THEN coalesce(was->>'language', '') ELSE m.origin_language END,
    in_deck = CASE WHEN 'daily' = ANY (back) THEN (was->>'daily')::boolean ELSE m.in_deck END,
    -- A name taken off the list finds the film no longer.
    search_terms = CASE WHEN given ? 'names' THEN array_to_string(ARRAY(
        SELECT name FROM unnest(string_to_array(coalesce(m.search_terms, ''), ' | ')) WITH ORDINALITY AS names(name, place)
        WHERE NOT EXISTS (SELECT 1 FROM unnest(jsonb_texts(before.fields->'names')) old WHERE lower(old) = names.name) ORDER BY place), ' | ')
      ELSE m.search_terms END
  WHERE m.id = film.id;

  IF given ?| ARRAY['directors', 'actors', 'music'] THEN
    INSERT INTO public.film_credits AS c (movie_id) VALUES (film.id)
    ON CONFLICT (movie_id) DO UPDATE SET
      directors = CASE WHEN 'directors' = ANY (back) THEN jsonb_texts(was->'directors') ELSE c.directors END,
      actors = CASE WHEN 'actors' = ANY (back) THEN jsonb_texts(was->'actors') ELSE c.actors END,
      music = CASE WHEN 'music' = ANY (back) THEN jsonb_texts(was->'music') ELSE c.music END;
  END IF;
  IF given ? 'out_on' THEN
    INSERT INTO public.upcoming_films AS u (movie_id, out_on) VALUES (film.id, was->>'out_on')
    ON CONFLICT (movie_id) DO UPDATE SET out_on = CASE WHEN 'out_on' = ANY (back) THEN was->>'out_on' ELSE u.out_on END;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.save_film_edits(integer, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_film_edits(integer, jsonb, boolean) TO service_role;

-- The owner's choice of poster (see film_edits.poster; null: back to the automatic one). Returns its new number.
CREATE OR REPLACE FUNCTION public.save_film_poster(p_movie_id integer, p_poster text)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  version integer;
BEGIN
  PERFORM public.save_film_edits(p_movie_id, '{}'::jsonb);
  UPDATE public.film_edits e SET poster = p_poster, poster_version = e.poster_version + 1, poster_checked_at = now(), updated_at = now()
  WHERE e.movie_id = p_movie_id
  RETURNING e.poster_version INTO version;
  RETURN version;
END;
$$;
REVOKE ALL ON FUNCTION public.save_film_poster(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_film_poster(integer, text) TO service_role;

-- A film nobody else knows, added by hand. The API looks for the same film first. Returns its id.
CREATE OR REPLACE FUNCTION public.add_film_by_hand(film jsonb)
RETURNS integer
LANGUAGE sql
SET search_path = public
AS $$
  INSERT INTO public.movies (id, title, year, genres, popularity, in_deck, origin_language, tags, source)
  VALUES (nextval('public.movies_imported_id_seq'), left(film->>'title', 200), (film->>'year')::integer, jsonb_texts(film->'genres'), 10, false, coalesce(film->>'language', ''), '{}', 'owner')
  RETURNING id;
$$;
REVOKE ALL ON FUNCTION public.add_film_by_hand(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_film_by_hand(jsonb) TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- One film that is in the list twice: everything people did with p_from goes to p_into, and p_from goes. Only a film that
-- was imported may go (the catalog's own would come back with the next start of the server).
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_films(p_from integer, p_into integer)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  gone public.movies%ROWTYPE;
  stays public.movies%ROWTYPE;
  ratings integer;
  diary integer;
  saved integer;
BEGIN
  IF p_from = p_into OR p_from < 1000000 THEN
    RAISE EXCEPTION 'This film stays' USING errcode = '22023';
  END IF;
  PERFORM 1 FROM public.movies m WHERE m.id IN (p_from, p_into) ORDER BY m.id FOR UPDATE;
  SELECT * INTO gone FROM public.movies m WHERE m.id = p_from;
  SELECT * INTO stays FROM public.movies m WHERE m.id = p_into;
  IF gone.id IS NULL OR stays.id IS NULL THEN
    RAISE EXCEPTION 'No such film' USING errcode = 'P0002';
  END IF;

  -- Somebody who did the same with both keeps what they did with the one that stays.
  UPDATE public.user_ratings r SET movie_id = p_into
  WHERE r.movie_id = p_from AND NOT EXISTS (SELECT 1 FROM public.user_ratings o WHERE o.user_id = r.user_id AND o.movie_id = p_into);
  GET DIAGNOSTICS ratings = ROW_COUNT;
  UPDATE public.diary_entries d SET movie_id = p_into WHERE d.movie_id = p_from;
  GET DIAGNOSTICS diary = ROW_COUNT;
  UPDATE public.watchlist w SET movie_id = p_into
  WHERE w.movie_id = p_from AND NOT EXISTS (SELECT 1 FROM public.watchlist o WHERE o.user_id = w.user_id AND o.movie_id = p_into);
  GET DIAGNOSTICS saved = ROW_COUNT;

  UPDATE public.users u SET favorite_movie_id = p_into WHERE u.favorite_movie_id = p_from;
  UPDATE public.users u SET top_movie_ids = CASE WHEN p_into = ANY (u.top_movie_ids) OR p_into = ANY (u.hated_movie_ids) THEN array_remove(u.top_movie_ids, p_from) ELSE array_replace(u.top_movie_ids, p_from, p_into) END
  WHERE p_from = ANY (u.top_movie_ids);
  UPDATE public.users u SET hated_movie_ids = CASE WHEN p_into = ANY (u.hated_movie_ids) OR p_into = ANY (u.top_movie_ids) THEN array_remove(u.hated_movie_ids, p_from) ELSE array_replace(u.hated_movie_ids, p_from, p_into) END
  WHERE p_from = ANY (u.hated_movie_ids);

  INSERT INTO public.year_list_films AS list (year, movie_id, times, hidden)
  SELECT y.year, p_into, y.times, y.hidden FROM public.year_list_films y WHERE y.movie_id = p_from
  ON CONFLICT (year, movie_id) DO UPDATE SET times = least(list.times + excluded.times, 1000000);

  UPDATE public.daily_sets s SET
    movie_ids = CASE WHEN p_into = ANY (s.movie_ids) THEN array_remove(s.movie_ids, p_from) ELSE array_replace(s.movie_ids, p_from, p_into) END,
    slots = coalesce((SELECT jsonb_agg(CASE WHEN (slot->>'id')::integer = p_from THEN slot || jsonb_build_object('id', p_into) ELSE slot END ORDER BY place)
      FROM jsonb_array_elements(s.slots) WITH ORDINALITY AS t(slot, place)
      WHERE NOT ((slot->>'id')::integer = p_from AND p_into = ANY (s.movie_ids))), '[]'::jsonb)
  WHERE p_from = ANY (s.movie_ids);
  UPDATE public.daily_batches b SET movie_ids = CASE WHEN p_into = ANY (b.movie_ids) THEN array_remove(b.movie_ids, p_from) ELSE array_replace(b.movie_ids, p_from, p_into) END
  WHERE p_from = ANY (b.movie_ids);

  UPDATE public.challenge_responses a SET answers = (a.answers - p_from::text) || CASE WHEN a.answers ? p_into::text THEN '{}'::jsonb ELSE jsonb_build_object(p_into::text, a.answers->p_from::text) END
  WHERE a.answers ? p_from::text;
  UPDATE public.challenges c SET
    movie_ids = CASE WHEN p_into = ANY (c.movie_ids) THEN array_remove(c.movie_ids, p_from) ELSE array_replace(c.movie_ids, p_from, p_into) END,
    answers = CASE WHEN c.answers ? p_from::text THEN (c.answers - p_from::text) || CASE WHEN c.answers ? p_into::text THEN '{}'::jsonb ELSE jsonb_build_object(p_into::text, c.answers->p_from::text) END ELSE c.answers END
  WHERE p_from = ANY (c.movie_ids);

  INSERT INTO public.film_credits (movie_id, directors, actors, music, checked_at)
  SELECT p_into, c.directors, c.actors, c.music, c.checked_at FROM public.film_credits c WHERE c.movie_id = p_from
  ON CONFLICT (movie_id) DO NOTHING;
  INSERT INTO public.upcoming_films (movie_id, out_on, title, moved)
  SELECT p_into, u.out_on, u.title, u.moved FROM public.upcoming_films u WHERE u.movie_id = p_from
  ON CONFLICT (movie_id) DO NOTHING;

  UPDATE public.film_aliases a SET movie_id = p_into WHERE a.movie_id = p_from;
  DELETE FROM public.film_posters p WHERE p.imdb_id = 'f' || p_from;
  DELETE FROM public.movies m WHERE m.id = p_from;
  UPDATE public.movies m SET
    wikidata_id = coalesce(m.wikidata_id, gone.wikidata_id),
    imdb_id = coalesce(m.imdb_id, gone.imdb_id),
    genres = CASE WHEN cardinality(m.genres) = 0 THEN gone.genres ELSE m.genres END,
    origin_language = CASE WHEN m.origin_language = '' THEN gone.origin_language ELSE m.origin_language END,
    popularity = greatest(m.popularity, gone.popularity),
    search_terms = left(array_to_string(ARRAY(
      SELECT name FROM unnest(string_to_array(concat_ws(' | ', m.search_terms, lower(gone.title), gone.search_terms), ' | ')) WITH ORDINALITY AS names(name, place)
      WHERE name <> '' GROUP BY name ORDER BY min(place)), ' | '), 2000)
  WHERE m.id = p_into;
  INSERT INTO public.film_aliases (key, movie_id)
  SELECT known.key, p_into FROM (VALUES (gone.wikidata_id), (gone.imdb_id)) AS known(key)
  WHERE known.key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.movies m WHERE m.id = p_into AND known.key IN (m.wikidata_id, m.imdb_id))
  ON CONFLICT (key) DO UPDATE SET movie_id = excluded.movie_id;

  RETURN jsonb_build_object('ratings', ratings, 'diary', diary, 'saved', saved);
END;
$$;
REVOKE ALL ON FUNCTION public.merge_films(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_films(integer, integer) TO service_role;

-- As before (20270101120000_year_list_films.sql), and a film that was merged into another is that other one.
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
  IF found_id IS NULL THEN
    SELECT a.movie_id INTO found_id FROM public.film_aliases a WHERE a.key = imdb;
  END IF;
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
      SELECT a.movie_id INTO found_id FROM public.film_aliases a WHERE a.key IN (film_qid, film->>'imdb_id') ORDER BY a.key LIMIT 1;
    END IF;

    IF found_id IS NULL THEN
      UPDATE public.movies m
      SET wikidata_id = film_qid,
          imdb_id = coalesce(m.imdb_id, film->>'imdb_id'),
          search_terms = left(concat_ws(' | ', m.search_terms, film->>'search_terms'), 2000)
      WHERE m.id = (
        SELECT c.id FROM public.movies c
        WHERE c.wikidata_id IS NULL AND (
          c.imdb_id = film->>'imdb_id'
          OR (c.source IN ('catalog', 'owner') AND lower(c.title) = lower(film->>'title') AND c.year = (film->>'year')::integer)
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

-- As before (20270101180000_upcoming_films.sql), without the films that were merged into another.
CREATE OR REPLACE FUNCTION public.film_news_missing(qids text[])
RETURNS SETOF text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT asked.qid FROM unnest(qids) WITH ORDINALITY AS asked(qid, place)
  WHERE NOT EXISTS (SELECT 1 FROM public.movies m WHERE m.wikidata_id = asked.qid)
    AND NOT EXISTS (SELECT 1 FROM public.film_aliases a WHERE a.key = asked.qid)
    AND NOT EXISTS (SELECT 1 FROM public.film_news_skipped s WHERE s.qid = asked.qid AND s.skipped_at > now() - interval '30 days')
  ORDER BY asked.place;
$$;
REVOKE ALL ON FUNCTION public.film_news_missing(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.film_news_missing(text[]) TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- The day's ten: one film for another. p_slots is the whole new list, p_before the films it was made from: when somebody
-- changed the day meanwhile, nothing happens and the answer is null. Who has opened the day already gets the new film too,
-- unless they have answered the old one. Returns how many people that were.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.swap_daily_film(p_day date, p_before integer[], p_old integer, p_new integer, p_slots jsonb, p_face_off text)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  people integer;
BEGIN
  IF p_old <> ALL (p_before) OR p_new = ANY (p_before) THEN
    RAISE EXCEPTION 'Not that film' USING errcode = '22023';
  END IF;
  UPDATE public.daily_sets s SET movie_ids = array_replace(s.movie_ids, p_old, p_new), slots = p_slots, face_off = p_face_off
  WHERE s.day = p_day AND s.movie_ids = p_before;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  UPDATE public.daily_batches b SET movie_ids = array_replace(b.movie_ids, p_old, p_new)
  WHERE b.day = p_day AND p_old = ANY (b.movie_ids) AND p_new <> ALL (b.movie_ids)
    AND NOT EXISTS (SELECT 1 FROM public.user_ratings r WHERE r.user_id = b.user_id AND r.movie_id = p_old AND r.rated_at >= p_day::timestamp AT TIME ZONE 'UTC');
  GET DIAGNOSTICS people = ROW_COUNT;
  RETURN people;
END;
$$;
REVOKE ALL ON FUNCTION public.swap_daily_film(date, integer[], integer, integer, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.swap_daily_film(date, integer[], integer, integer, jsonb, text) TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- What the admin app reads. Never the text of a message or a diary note.
-- ---------------------------------------------------------------------------------------------------------------------
-- Members by name, email address, invite code or id. p_filter: all, new, active, suspended, waiting (for the badge), plus.
CREATE OR REPLACE FUNCTION public.admin_find_people(p_search text, p_filter text, p_limit integer, p_offset integer)
RETURNS TABLE (id uuid, display_name text, email text, country text, photo_url text, created_at timestamptz, last_active_at timestamptz,
  is_active boolean, verification_status text, plus_until timestamptz, films bigint, total bigint)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH wanted AS (SELECT lower(btrim(coalesce(p_search, ''))) AS q),
  hits AS (
    SELECT u.id, u.display_name, u.email, u.country, u.photo_url, u.created_at, u.last_active_at, u.is_active, u.verification_status, u.plus_until,
      count(*) OVER () AS total,
      CASE WHEN w.q = '' THEN 0 WHEN lower(u.display_name) = w.q OR lower(u.email) = w.q THEN 0 WHEN position(w.q IN lower(u.display_name)) = 1 THEN 1 ELSE 2 END AS rank
    FROM public.users u CROSS JOIN wanted w
    WHERE u.deleted_at IS NULL
      AND (w.q = '' OR position(w.q IN lower(u.display_name)) > 0 OR position(w.q IN lower(u.email)) > 0 OR lower(u.referral_code) = w.q OR u.id::text = w.q)
      AND CASE p_filter
        WHEN 'new' THEN u.created_at > now() - interval '7 days'
        WHEN 'active' THEN u.last_active_at > now() - interval '7 days'
        WHEN 'suspended' THEN NOT u.is_active
        WHEN 'waiting' THEN u.verification_status = 'pending'
        WHEN 'plus' THEN u.plus_until > now()
        ELSE true END
    ORDER BY rank, u.created_at DESC, u.id
    LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0)
  )
  SELECT h.id, h.display_name, h.email, h.country, h.photo_url, h.created_at, h.last_active_at, h.is_active, h.verification_status, h.plus_until,
    (SELECT count(*) FROM public.user_ratings r WHERE r.user_id = h.id AND r.rating <> 'skip'), h.total
  FROM hits h ORDER BY h.rank, h.created_at DESC, h.id;
$$;
REVOKE ALL ON FUNCTION public.admin_find_people(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_find_people(text, text, integer, integer) TO service_role;

-- One member in numbers.
CREATE OR REPLACE FUNCTION public.admin_person_numbers(p_user uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'films', (SELECT count(*) FROM public.user_ratings r WHERE r.user_id = p_user AND r.rating <> 'skip'),
    'loved', (SELECT count(*) FROM public.user_ratings r WHERE r.user_id = p_user AND r.rating = 'love'),
    'not_seen', (SELECT count(*) FROM public.user_ratings r WHERE r.user_id = p_user AND r.rating = 'skip'),
    'last_answer', (SELECT max(r.rated_at) FROM public.user_ratings r WHERE r.user_id = p_user),
    'days', (SELECT count(*) FROM public.daily_batches b WHERE b.user_id = p_user AND b.seq = 0),
    'diary', (SELECT count(*) FROM public.diary_entries d WHERE d.user_id = p_user),
    'watchlist', (SELECT count(*) FROM public.watchlist w WHERE w.user_id = p_user),
    'friends', (SELECT count(*) FROM public.film_friends f WHERE f.user_id = p_user),
    'matches', (SELECT count(*) FROM public.matches m WHERE p_user IN (m.user_a, m.user_b)),
    'challenges', (SELECT count(*) FROM public.challenges c WHERE c.owner_id = p_user),
    'invited', (SELECT count(*) FROM public.users i WHERE i.referred_by = p_user),
    'blocked', (SELECT count(*) FROM public.blocks b WHERE b.blocker_id = p_user),
    'blocked_by', (SELECT count(*) FROM public.blocks b WHERE b.blocked_id = p_user),
    'devices', (SELECT count(*) FROM public.push_tokens t WHERE t.user_id = p_user),
    'sessions', (SELECT count(DISTINCT t.family_id) FROM public.refresh_tokens t WHERE t.user_id = p_user AND t.revoked_at IS NULL AND t.expires_at > now())
  );
$$;
REVOKE ALL ON FUNCTION public.admin_person_numbers(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_person_numbers(uuid) TO service_role;

-- Films by any of their names, or by number, IMDb or Wikidata id. p_filter: all, added (by people, to the year's list), new
-- (the latest in the list), upcoming, daily (may be one of the ten), edited, hidden.
CREATE OR REPLACE FUNCTION public.admin_find_films(p_search text, p_filter text, p_limit integer, p_offset integer)
RETURNS TABLE (id integer, title text, year integer, genres text[], origin_language text, popularity integer, in_deck boolean, source text, imdb_id text,
  out_on text, added bigint, edited boolean, hidden boolean, answers bigint, total bigint)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH wanted AS (SELECT lower(btrim(coalesce(p_search, ''))) AS q),
  hits AS (
    SELECT m.id, m.title, m.year, m.genres, m.origin_language, m.popularity, m.in_deck, m.source, m.imdb_id, u.out_on,
      coalesce(y.times, 0) AS added, coalesce(e.fields <> '{}'::jsonb OR e.poster IS NOT NULL, false) AS edited, coalesce(e.hidden, false) AS hidden,
      count(*) OVER () AS total,
      row_number() OVER (ORDER BY
        CASE WHEN w.q = '' THEN 0 WHEN lower(m.title) = w.q THEN 0 WHEN position(w.q IN lower(m.title)) = 1 THEN 1 WHEN position(w.q IN lower(m.title)) > 0 THEN 2 ELSE 3 END,
        CASE WHEN p_filter = 'added' THEN y.times END DESC NULLS LAST,
        CASE WHEN p_filter = 'upcoming' THEN u.out_on END ASC NULLS LAST,
        CASE WHEN p_filter IN ('edited', 'hidden') THEN e.updated_at END DESC NULLS LAST,
        CASE WHEN p_filter = 'new' THEN m.id END DESC NULLS LAST,
        m.popularity DESC, m.id) AS place
    FROM public.movies m CROSS JOIN wanted w
    LEFT JOIN public.upcoming_films u ON u.movie_id = m.id
    LEFT JOIN public.film_edits e ON e.movie_id = m.id
    LEFT JOIN (SELECT l.movie_id, sum(l.times)::bigint AS times FROM public.year_list_films l GROUP BY l.movie_id) y ON y.movie_id = m.id
    WHERE (w.q = '' OR position(w.q IN lower(m.title)) > 0 OR position(w.q IN coalesce(m.search_terms, '')) > 0 OR m.id::text = w.q OR lower(m.imdb_id) = w.q OR lower(m.wikidata_id) = w.q)
      AND CASE p_filter
        WHEN 'added' THEN coalesce(y.times, 0) > 0
        WHEN 'new' THEN m.id >= 1000000
        WHEN 'upcoming' THEN u.movie_id IS NOT NULL AND (u.out_on IS NULL OR left(u.out_on || '-99-99', 10) > to_char(now(), 'YYYY-MM-DD'))
        WHEN 'daily' THEN m.in_deck
        WHEN 'edited' THEN e.fields <> '{}'::jsonb OR e.poster IS NOT NULL
        WHEN 'hidden' THEN e.hidden
        ELSE true END
  )
  SELECT h.id, h.title, h.year, h.genres, h.origin_language, h.popularity, h.in_deck, h.source, h.imdb_id, h.out_on, h.added, h.edited, h.hidden,
    (SELECT count(*) FROM public.user_ratings r WHERE r.movie_id = h.id AND r.rating <> 'skip'), h.total
  FROM hits h ORDER BY h.place LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
$$;
REVOKE ALL ON FUNCTION public.admin_find_films(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_find_films(text, text, integer, integer) TO service_role;

-- How much people did with a film, and when it was one of the day's ten.
CREATE OR REPLACE FUNCTION public.admin_film_numbers(p_movie integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'liked', (SELECT count(*) FROM public.user_ratings r WHERE r.movie_id = p_movie AND r.rating = 'love'),
    'disliked', (SELECT count(*) FROM public.user_ratings r WHERE r.movie_id = p_movie AND r.rating = 'hate'),
    'so_so', (SELECT count(*) FROM public.user_ratings r WHERE r.movie_id = p_movie AND r.rating = 'meh'),
    'not_seen', (SELECT count(*) FROM public.user_ratings r WHERE r.movie_id = p_movie AND r.rating = 'skip'),
    'diary', (SELECT count(*) FROM public.diary_entries d WHERE d.movie_id = p_movie),
    'watchlist', (SELECT count(*) FROM public.watchlist w WHERE w.movie_id = p_movie),
    'favourite', (SELECT count(*) FROM public.users u WHERE u.deleted_at IS NULL AND p_movie = ANY (u.top_movie_ids)),
    'added', (SELECT coalesce(sum(l.times), 0) FROM public.year_list_films l WHERE l.movie_id = p_movie),
    'days', (SELECT coalesce(jsonb_agg(s.day ORDER BY s.day DESC), '[]'::jsonb) FROM (SELECT d.day FROM public.daily_sets d WHERE p_movie = ANY (d.movie_ids) ORDER BY d.day DESC LIMIT 5) s)
  );
$$;
REVOKE ALL ON FUNCTION public.admin_film_numbers(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_film_numbers(integer) TO service_role;

-- The first page: what waits for the owner, and how the app is doing.
CREATE OR REPLACE FUNCTION public.admin_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'people', (SELECT count(*) FROM public.users u WHERE u.deleted_at IS NULL AND NOT u.is_demo),
    'new_7d', (SELECT count(*) FROM public.users u WHERE u.deleted_at IS NULL AND NOT u.is_demo AND u.created_at > now() - interval '7 days'),
    'active_1d', (SELECT count(*) FROM public.users u WHERE u.deleted_at IS NULL AND NOT u.is_demo AND u.last_active_at > now() - interval '1 day'),
    'active_7d', (SELECT count(*) FROM public.users u WHERE u.deleted_at IS NULL AND NOT u.is_demo AND u.last_active_at > now() - interval '7 days'),
    'suspended', (SELECT count(*) FROM public.users u WHERE u.deleted_at IS NULL AND NOT u.is_active),
    'reports', (SELECT count(*) FROM public.moderation_queue q WHERE q.status IN ('open', 'reviewing')),
    'underage', (SELECT count(*) FROM public.moderation_queue q JOIN public.reports r ON r.id = q.report_id WHERE q.status IN ('open', 'reviewing') AND r.reason = 'underage'),
    'badges', (SELECT count(*) FROM public.users u WHERE u.deleted_at IS NULL AND u.verification_status = 'pending'),
    'feedback', (SELECT count(*) FROM public.feedback f WHERE f.status = 'new'),
    'films', (SELECT count(*) FROM public.movies),
    'upcoming', (SELECT count(*) FROM public.upcoming_films u WHERE u.out_on IS NULL OR left(u.out_on || '-99-99', 10) > to_char(now(), 'YYYY-MM-DD')),
    'added', (SELECT count(*) FROM public.year_list_films l WHERE l.times > 0),
    'hidden', (SELECT count(*) FROM public.film_edits e WHERE e.hidden),
    'played_today', (SELECT count(*) FROM public.daily_batches b WHERE b.day = (now() AT TIME ZONE 'UTC')::date AND b.seq = 0),
    'by_day', (SELECT jsonb_agg(jsonb_build_object(
        'day', to_char(d, 'YYYY-MM-DD'),
        'new', (SELECT count(*) FROM public.users u WHERE NOT u.is_demo AND u.created_at >= d AT TIME ZONE 'UTC' AND u.created_at < (d + interval '1 day') AT TIME ZONE 'UTC'),
        'played', (SELECT count(*) FROM public.daily_batches b WHERE b.day = d::date AND b.seq = 0)) ORDER BY d)
      FROM generate_series(date_trunc('day', now() AT TIME ZONE 'UTC') - interval '13 days', date_trunc('day', now() AT TIME ZONE 'UTC'), interval '1 day') d)
  );
$$;
REVOKE ALL ON FUNCTION public.admin_overview() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_overview() TO service_role;

-- The admin app's own log is read newest first.
CREATE INDEX IF NOT EXISTS audit_logs_admin_idx ON public.audit_logs (id DESC) WHERE action LIKE 'admin.%';
