-- Lists of films that members make themselves, such as "Most awaited of 2027" (server/services/filmListsService.js).
-- Their film friends see them on the People page, and so does anyone who has the link. Switched off until FILM_LISTS=on is
-- set for the server: run this first, then set it. Deleting an account deletes its lists.

CREATE TABLE IF NOT EXISTS public.film_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- What the link carries: nobody finds a list by counting.
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  owner_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
  -- In the owner's order.
  movie_ids integer[] NOT NULL CHECK (cardinality(movie_ids) BETWEEN 1 AND 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS film_lists_owner_idx ON public.film_lists (owner_id, updated_at DESC);
ALTER TABLE public.film_lists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.film_lists FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.film_lists TO service_role;

-- The films of a list that weren't out when they were put on it. Once such a film is out, its owner is told, once.
CREATE TABLE IF NOT EXISTS public.film_list_waits (
  list_id uuid NOT NULL REFERENCES public.film_lists(id) ON DELETE CASCADE,
  movie_id integer NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
  out_at timestamptz,
  PRIMARY KEY (list_id, movie_id)
);
CREATE INDEX IF NOT EXISTS film_list_waits_movie_idx ON public.film_list_waits (movie_id) WHERE out_at IS NULL;
ALTER TABLE public.film_list_waits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.film_list_waits FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.film_list_waits TO service_role;

-- Saves a list with the films that aren't out yet, all or nothing. p_new: make it, else change the one with this code.
-- Answers 'saved', 'gone' (the owner has no such list), 'full' (p_most lists already) or 'taken' (the code is somebody's).
CREATE OR REPLACE FUNCTION public.save_film_list(p_owner uuid, p_code text, p_title text, p_movie_ids integer[], p_waiting integer[], p_new boolean, p_most integer)
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  saved uuid;
BEGIN
  IF p_new THEN
    -- Two taps at the same moment count one after the other.
    PERFORM pg_advisory_xact_lock(hashtext('film_lists'), hashtext(p_owner::text));
    IF (SELECT count(*) FROM public.film_lists l WHERE l.owner_id = p_owner) >= p_most THEN
      RETURN 'full';
    END IF;
    INSERT INTO public.film_lists (code, owner_id, title, movie_ids) VALUES (p_code, p_owner, p_title, p_movie_ids)
    ON CONFLICT (code) DO NOTHING RETURNING id INTO saved;
    IF saved IS NULL THEN
      RETURN 'taken';
    END IF;
  ELSE
    UPDATE public.film_lists l SET title = p_title, movie_ids = p_movie_ids, updated_at = now()
    WHERE l.code = p_code AND l.owner_id = p_owner RETURNING l.id INTO saved;
    IF saved IS NULL THEN
      RETURN 'gone';
    END IF;
    DELETE FROM public.film_list_waits w WHERE w.list_id = saved AND NOT (w.movie_id = ANY (p_movie_ids));
  END IF;
  INSERT INTO public.film_list_waits (list_id, movie_id)
  SELECT saved, waiting FROM unnest(p_waiting) AS waiting WHERE waiting = ANY (p_movie_ids)
  ON CONFLICT (list_id, movie_id) DO NOTHING;
  RETURN 'saved';
END;
$$;
REVOKE ALL ON FUNCTION public.save_film_list(uuid, text, text, integer[], integer[], boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_film_list(uuid, text, text, integer[], integer[], boolean, integer) TO service_role;

-- Two films that were one and the same: on every list the one that stays takes the place, then everything merge_films does
-- (20270103090000_admin_app.sql). All or nothing: when that one refuses, the lists stay as they were.
CREATE OR REPLACE FUNCTION public.merge_films_and_lists(p_from integer, p_into integer)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.movies m WHERE m.id = p_into) THEN
    RAISE EXCEPTION 'No such film' USING errcode = 'P0002';
  END IF;
  UPDATE public.film_lists l SET movie_ids = CASE WHEN p_into = ANY (l.movie_ids) THEN array_remove(l.movie_ids, p_from) ELSE array_replace(l.movie_ids, p_from, p_into) END
  WHERE p_from = ANY (l.movie_ids) AND p_from <> p_into;
  INSERT INTO public.film_list_waits (list_id, movie_id, out_at)
  SELECT w.list_id, p_into, w.out_at FROM public.film_list_waits w WHERE w.movie_id = p_from
  ON CONFLICT (list_id, movie_id) DO NOTHING;
  RETURN public.merge_films(p_from, p_into);
END;
$$;
REVOKE ALL ON FUNCTION public.merge_films_and_lists(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_films_and_lists(integer, integer) TO service_role;
