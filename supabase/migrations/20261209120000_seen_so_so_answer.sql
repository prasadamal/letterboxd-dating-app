-- A fourth answer: 'meh' = "seen it, so-so". Until now 'skip' meant both "haven't seen it" and "seen it, no
-- strong feeling", so matching (and the "Not seen" count) treated films people had watched as unseen.
-- 'meh' counts as seen (for "watched the same rare film" and a film's seen odds) but never as liked or not.
ALTER TABLE public.user_ratings DROP CONSTRAINT IF EXISTS user_ratings_rating_check;
ALTER TABLE public.user_ratings ADD CONSTRAINT user_ratings_rating_check CHECK (rating IN ('love', 'hate', 'skip', 'meh'));

-- Community counts gain so_so (a new last column, so existing readers keep working).
CREATE OR REPLACE VIEW public.movie_rating_stats WITH (security_invoker = true) AS
  SELECT movie_id,
         count(*) FILTER (WHERE rating = 'love')::int AS likes,
         count(*) FILTER (WHERE rating = 'hate')::int AS dislikes,
         count(*) FILTER (WHERE rating = 'skip')::int AS not_seen,
         count(*) FILTER (WHERE rating = 'meh')::int AS so_so
  FROM public.user_ratings GROUP BY movie_id;
REVOKE ALL ON public.movie_rating_stats FROM anon, authenticated;

-- A "haven't seen it" on a film the same person logged in their diary was really "seen it, so-so".
UPDATE public.user_ratings r SET rating = 'meh'
WHERE r.rating = 'skip'
  AND EXISTS (SELECT 1 FROM public.diary_entries d WHERE d.user_id = r.user_id AND d.movie_id = r.movie_id);
