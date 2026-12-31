-- What the owner sent to members' phones and browsers from the admin page (server/services/announcementService.js).
--
-- One row per send, a try-out on the owner's own phone included. It holds the words and counts, never who got it.
-- The same words can go to everyone only once: the unique index refuses a second row, also when a button is tapped
-- twice or two pages are open. Only a send that reached nobody ('failed') may be tried again.
--
-- Safe to run twice, and safe before or after any deploy: without it the admin page says that it isn't ready yet.
CREATE TABLE IF NOT EXISTS public.announcements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  audience text NOT NULL CHECK (audience IN ('test', 'everyone')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 180),
  content_key text NOT NULL,
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  people integer NOT NULL DEFAULT 0,
  devices integer NOT NULL DEFAULT 0,
  accepted integer NOT NULL DEFAULT 0,
  refused integer NOT NULL DEFAULT 0,
  errors jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Expo's receipt numbers, to ask later whether Google or Apple took the message, and the answer.
  tickets jsonb NOT NULL DEFAULT '[]'::jsonb,
  receipts jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS announcements_everyone_once ON public.announcements (content_key)
  WHERE audience = 'everyone' AND status <> 'failed';
CREATE INDEX IF NOT EXISTS announcements_newest_idx ON public.announcements (created_at DESC);
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.announcements FROM PUBLIC, anon, authenticated;
