-- Sign in with Apple (server/routes/auth.js /auth/apple): the Apple account ("sub") connected to a member.
-- One TwoTickets account per Apple account, as with Google (20261205130000_google_sign_in.sql).
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS apple_sub text;

CREATE UNIQUE INDEX IF NOT EXISTS users_apple_sub_key ON public.users (apple_sub) WHERE apple_sub IS NOT NULL;
