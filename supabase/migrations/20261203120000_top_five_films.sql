-- Top Five: members can pick five favourite films instead of four. Favourites in common are now the
-- strongest signal in matching (server/lib/tasteMatch.js). Until this runs, the API refuses a fifth
-- film with a friendly message and everything else keeps working.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_top_movie_ids_max_four;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_top_movie_ids_max_five') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_top_movie_ids_max_five CHECK (coalesce(array_length(top_movie_ids, 1), 0) <= 5);
  END IF;
END $$;
