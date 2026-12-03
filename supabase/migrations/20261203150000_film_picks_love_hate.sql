-- Film picks: the two films a member loves most (top_movie_ids, first = loved most) and the two they
-- can't stand (hated_movie_ids). Matching leads with both: a film you both can't stand is as strong a
-- sign as one you both love (server/lib/tasteMatch.js). Film ids are checked by the API when saved;
-- films removed from the catalog are skipped when shown. Until this runs, the API keeps loved picks
-- working and asks members to add hated picks after the update.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS hated_movie_ids integer[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_hated_movie_ids_max_two') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_hated_movie_ids_max_two CHECK (coalesce(array_length(hated_movie_ids, 1), 0) <= 2);
  END IF;
END $$;

-- Loved picks are now two. Lists saved under Top Four keep their first two films; the API only ever
-- reads two, and the older limit of four stays so app versions still in use can save without errors.
COMMENT ON COLUMN public.users.top_movie_ids IS 'Loved picks: up to two films, the one loved most first (the API reads the first two)';
COMMENT ON COLUMN public.users.hated_movie_ids IS 'Hated picks: up to two films the member can''t stand';
