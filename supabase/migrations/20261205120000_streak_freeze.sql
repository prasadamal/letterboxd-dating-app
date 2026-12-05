-- Streak freeze: one missed day a week is forgiven (server/lib/streaks.js). The last day a freeze covered.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS streak_freeze_day date;
