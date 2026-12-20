-- Three-film friend challenges: a member picks three films they have already rated and shares them as a
-- link; a friend answers the three in any browser, with no account, and both see the answers side by side.
-- They live beside the daily ten-film challenges, so the one-per-day rule now applies to the daily kind only.
-- Only the owner's answers to these three films are stored on the challenge; no profile is made public.
ALTER TABLE public.challenges ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'daily';
ALTER TABLE public.challenges DROP CONSTRAINT IF EXISTS challenges_kind_check;
ALTER TABLE public.challenges ADD CONSTRAINT challenges_kind_check CHECK (kind IN ('daily', 'three'));
-- A three-film link stops taking answers after this (daily challenges keep no end date).
ALTER TABLE public.challenges ADD COLUMN IF NOT EXISTS expires_at timestamptz;

ALTER TABLE public.challenges DROP CONSTRAINT IF EXISTS challenges_owner_id_day_key;
CREATE UNIQUE INDEX IF NOT EXISTS challenges_daily_owner_day_key ON public.challenges (owner_id, day) WHERE kind = 'daily';
CREATE INDEX IF NOT EXISTS challenges_owner_kind_created_idx ON public.challenges (owner_id, kind, created_at DESC);
