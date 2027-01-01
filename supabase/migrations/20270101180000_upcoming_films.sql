-- Films that aren't out yet (services/comingService.js): the release date Wikidata gives for a film found there, as exactly
-- as it is known: a day (2027-04-14), a month (2027-05) or a year (2027). The films we list ourselves have theirs in
-- data/upcomingFilms.js. Nobody's data: only films and dates.
CREATE TABLE IF NOT EXISTS public.upcoming_films (
  movie_id integer PRIMARY KEY REFERENCES public.movies(id) ON DELETE CASCADE,
  out_on text NOT NULL CHECK (out_on ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$')
);
ALTER TABLE public.upcoming_films ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.upcoming_films FROM anon, authenticated;
