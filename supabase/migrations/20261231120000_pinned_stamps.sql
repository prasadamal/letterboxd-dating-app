-- Film stamps (server/lib/filmStamps.js): the up to three stamps a member pins for others to see.
-- Until this runs, the app shows each member's best three instead and pinning says it isn't ready.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS pinned_stamps text[] NOT NULL DEFAULT '{}';
