-- A report reason for someone who seems under 18, or anything sexual involving a child (Play's child safety rules).
-- Apply this before the API version that accepts 'underage' goes live.
ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_reason_check;
ALTER TABLE public.reports ADD CONSTRAINT reports_reason_check
  CHECK (reason IN ('spam', 'harassment', 'fake_profile', 'inappropriate', 'underage', 'other'));
