-- Google sign-in (server/routes/auth.js /auth/google): the Google account ("sub") connected to a member.
-- One TwoTickets account per Google account.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS google_sub text;

CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_key ON public.users (google_sub) WHERE google_sub IS NOT NULL;
