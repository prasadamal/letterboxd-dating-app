-- Sign-in limits that every copy of the API shares.
--
-- The API can also run as a Supabase Edge Function (supabase/functions/api), in many short-lived workers. A count
-- kept in a worker's memory would start again at zero in every new worker, so there the sign-in, friend-code and
-- referral limits are counted in this table (server/lib/rateLimitStore.js). Render's single process keeps its
-- counts in memory and doesn't use it.
--
-- Keys are keyed hashes, so no email or address is stored. A row counts for one window (15 minutes); now and then
-- a call clears rows whose window ended more than a day ago.
--
-- Safe to run twice, and safe before or after any deploy: nothing reads it until the function is deployed.
CREATE TABLE IF NOT EXISTS public.rate_limit_hits (
  key text PRIMARY KEY,
  hits integer NOT NULL,
  reset_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limit_hits_reset_at_idx ON public.rate_limit_hits (reset_at);
ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rate_limit_hits FROM PUBLIC, anon, authenticated;

-- Counts one attempt for a key and says how many there have been in its window, and when the window ends.
CREATE OR REPLACE FUNCTION public.rate_limit_hit(p_key text, p_window_ms integer)
RETURNS TABLE(total_hits integer, resets_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_key IS NULL OR length(p_key) > 200 OR p_window_ms IS NULL OR p_window_ms < 1000 OR p_window_ms > 86400000 THEN
    RAISE EXCEPTION 'rate_limit_hit: invalid key or window';
  END IF;
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limit_hits WHERE reset_at < now() - interval '1 day';
  END IF;
  RETURN QUERY
  INSERT INTO public.rate_limit_hits AS r (key, hits, reset_at)
    VALUES (p_key, 1, now() + p_window_ms * interval '1 millisecond')
  ON CONFLICT (key) DO UPDATE SET
    hits = CASE WHEN r.reset_at <= now() THEN 1 ELSE r.hits + 1 END,
    reset_at = CASE WHEN r.reset_at <= now() THEN excluded.reset_at ELSE r.reset_at END
  RETURNING r.hits, r.reset_at;
END;
$$;

REVOKE ALL ON FUNCTION public.rate_limit_hit(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_hit(text, integer) TO service_role;
