-- Top four favourite films per member ("What's your top four?"). The first one is also kept in
-- favorite_movie_id, which matching, icebreakers and older app versions read, so nothing else changes.
-- Film ids are checked by the API when saved; films removed from the catalog are skipped when shown.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS top_movie_ids integer[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_top_movie_ids_max_four') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_top_movie_ids_max_four CHECK (coalesce(array_length(top_movie_ids, 1), 0) <= 4);
  END IF;
END $$;

-- Everyone who already picked an all-time favourite starts with it as their number one.
UPDATE public.users
SET top_movie_ids = ARRAY[favorite_movie_id]
WHERE favorite_movie_id IS NOT NULL AND top_movie_ids = '{}';
