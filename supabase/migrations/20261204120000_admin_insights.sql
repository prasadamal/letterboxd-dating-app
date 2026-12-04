-- Product insights for /admin, computed from data the app already stores. Aggregates only: the function
-- returns counts and shares, never names, emails or message text (it reads message counts, senders and times,
-- never message bodies). Demo and deleted accounts are left out. Service role only.
CREATE OR REPLACE FUNCTION public.admin_insights(window_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
WITH params AS (
  SELECT least(greatest(coalesce(window_days, 30), 1), 365) AS days,
         now() - make_interval(days => least(greatest(coalesce(window_days, 30), 1), 365)) AS since
),
real_users AS (
  SELECT u.* FROM public.users u WHERE coalesce(u.is_demo, false) = false AND u.deleted_at IS NULL
),

-- Matching: does a higher match score lead to people actually talking?
match_rows AS (
  SELECT m.*,
    CASE WHEN m.compatibility >= 80 THEN '80+'
         WHEN m.compatibility >= 70 THEN '70-79'
         WHEN m.compatibility >= 60 THEN '60-69'
         WHEN m.compatibility >= 50 THEN '50-59'
         ELSE 'under 50' END AS band,
    CASE WHEN m.compatibility >= 80 THEN 1 WHEN m.compatibility >= 70 THEN 2 WHEN m.compatibility >= 60 THEN 3
         WHEN m.compatibility >= 50 THEN 4 ELSE 5 END AS band_order
  FROM public.matches m
  WHERE m.user_a IN (SELECT id FROM real_users) AND m.user_b IN (SELECT id FROM real_users)
),
conversation_stats AS (
  SELECT c.match_id, count(msg.id) AS messages, count(DISTINCT msg.sender_id) AS senders
  FROM public.conversations c
  LEFT JOIN public.messages msg ON msg.conversation_id = c.id
  GROUP BY c.match_id
),
match_outcomes AS (
  SELECT mr.band, mr.band_order,
    (mr.user_a_intro_sent OR mr.user_b_intro_sent OR coalesce(cs.messages, 0) > 0) AS hello_sent,
    coalesce(mr.chat_unlocked, false) AS both_hellos,
    (coalesce(cs.messages, 0) >= 10 AND coalesce(cs.senders, 0) >= 2) AS real_conversation,
    EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id = mr.user_a AND b.blocked_id = mr.user_b) OR (b.blocker_id = mr.user_b AND b.blocked_id = mr.user_a)
    ) OR EXISTS (
      SELECT 1 FROM public.reports r
      WHERE (r.reporter_id = mr.user_a AND r.reported_id = mr.user_b) OR (r.reporter_id = mr.user_b AND r.reported_id = mr.user_a)
    ) AS blocked_or_reported
  FROM match_rows mr
  LEFT JOIN conversation_stats cs ON cs.match_id = mr.id
),
matching AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'band', band, 'matches', matches, 'helloSent', hello_sent, 'bothHellos', both_hellos,
    'realConversations', real_conversation, 'blockedOrReported', blocked_or_reported
  ) ORDER BY band_order), '[]'::jsonb) AS value
  FROM (
    SELECT band, band_order, count(*) AS matches,
      count(*) FILTER (WHERE hello_sent) AS hello_sent,
      count(*) FILTER (WHERE both_hellos) AS both_hellos,
      count(*) FILTER (WHERE real_conversation) AS real_conversation,
      count(*) FILTER (WHERE blocked_or_reported) AS blocked_or_reported
    FROM match_outcomes GROUP BY band, band_order
  ) per_band
),

-- Daily ten: how many of the ten people answer once they open it.
daily_batches_window AS (
  SELECT db.user_id, db.day, db.movie_ids
  FROM public.daily_batches db, params
  WHERE db.seq = 0 AND db.day >= (params.since)::date AND db.user_id IN (SELECT id FROM real_users)
),
daily_answers AS (
  SELECT dbw.user_id, dbw.day,
    least((SELECT count(*) FROM public.user_ratings ur WHERE ur.user_id = dbw.user_id AND ur.movie_id = ANY (dbw.movie_ids)), 10) AS answered
  FROM daily_batches_window dbw
),
daily AS (
  SELECT jsonb_build_object(
    'opened', (SELECT count(*) FROM daily_answers),
    'answeredAll', (SELECT count(*) FROM daily_answers WHERE answered >= 10),
    'answeredNone', (SELECT count(*) FROM daily_answers WHERE answered = 0),
    'averageAnswered', (SELECT round(avg(answered)::numeric, 1) FROM daily_answers),
    'histogram', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('answered', n, 'days', coalesce(c, 0)) ORDER BY n), '[]'::jsonb)
      FROM generate_series(0, 10) AS n
      LEFT JOIN (SELECT answered, count(*) AS c FROM daily_answers GROUP BY answered) h ON h.answered = n
    )
  ) AS value
),

-- Films most people say they haven't seen (too obscure for the daily ten, or wrongly estimated).
unseen_films AS (
  SELECT coalesce(jsonb_agg(f ORDER BY (f->>'unseenShare')::numeric DESC, (f->>'answers')::int DESC), '[]'::jsonb) AS value
  FROM (
    SELECT jsonb_build_object(
      'id', mv.id, 'title', mv.title, 'year', mv.year, 'language', mv.origin_language, 'popularity', mv.popularity,
      'answers', s.likes + s.dislikes + s.not_seen,
      'unseenShare', round(s.not_seen::numeric / nullif(s.likes + s.dislikes + s.not_seen, 0), 2)
    ) AS f
    FROM public.movie_rating_stats s
    JOIN public.movies mv ON mv.id = s.movie_id
    WHERE s.likes + s.dislikes + s.not_seen >= 5
    ORDER BY s.not_seen::numeric / nullif(s.likes + s.dislikes + s.not_seen, 0) DESC, s.not_seen DESC
    LIMIT 15
  ) top
),

-- Searches sent to Wikidata that found nothing: films or spellings people expect and can't find.
searches AS (
  SELECT jsonb_build_object(
    'lookups', (SELECT count(*) FROM public.movie_search_lookups l, params WHERE l.looked_up_at >= params.since),
    'foundNothing', (SELECT count(*) FROM public.movie_search_lookups l, params WHERE l.looked_up_at >= params.since AND l.found = 0),
    'recentNothing', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('term', x.term, 'at', x.looked_up_at) ORDER BY x.looked_up_at DESC), '[]'::jsonb)
      FROM (
        SELECT l.term, l.looked_up_at FROM public.movie_search_lookups l, params
        WHERE l.looked_up_at >= params.since AND l.found = 0 ORDER BY l.looked_up_at DESC LIMIT 30
      ) x
    )
  ) AS value
),

-- Signup and first week, for people who joined in the window.
joined AS (
  SELECT u.* FROM real_users u, params WHERE u.created_at >= params.since
),
funnel AS (
  SELECT jsonb_build_object(
    'signedUp', (SELECT count(*) FROM joined),
    'profileReady', (SELECT count(*) FROM joined WHERE coalesce(profile_completion, 0) >= 80),
    'rated10Films', (SELECT count(*) FROM joined j WHERE (SELECT count(*) FROM public.user_ratings ur WHERE ur.user_id = j.id) >= 10),
    'datingOn', (SELECT count(*) FROM joined WHERE coalesce(dating_enabled, false)),
    'matched', (SELECT count(*) FROM joined j WHERE EXISTS (SELECT 1 FROM public.matches m WHERE m.user_a = j.id OR m.user_b = j.id)),
    'sentMessage', (SELECT count(*) FROM joined j WHERE EXISTS (SELECT 1 FROM public.messages msg WHERE msg.sender_id = j.id)),
    'joinedOver7DaysAgo', (SELECT count(*) FROM joined WHERE created_at <= now() - interval '7 days'),
    'cameBackAfter7Days', (
      SELECT count(*) FROM joined
      WHERE created_at <= now() - interval '7 days' AND last_active_at >= created_at + interval '7 days'
    )
  ) AS value
),

activity AS (
  SELECT jsonb_build_object(
    'members', count(*),
    'active1Day', count(*) FILTER (WHERE last_active_at >= now() - interval '1 day'),
    'active7Days', count(*) FILTER (WHERE last_active_at >= now() - interval '7 days'),
    'active30Days', count(*) FILTER (WHERE last_active_at >= now() - interval '30 days')
  ) AS value
  FROM real_users
),

safety AS (
  SELECT jsonb_build_object(
    'blocks', (SELECT count(*) FROM public.blocks b, params WHERE b.created_at >= params.since),
    'reports', (SELECT count(*) FROM public.reports r, params WHERE r.created_at >= params.since),
    'reportsByReason', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'count', c) ORDER BY c DESC), '[]'::jsonb)
      FROM (SELECT r.reason, count(*) AS c FROM public.reports r, params WHERE r.created_at >= params.since GROUP BY r.reason) g
    )
  ) AS value
)

SELECT jsonb_build_object(
  'windowDays', (SELECT days FROM params),
  'generatedAt', now(),
  'activity', (SELECT value FROM activity),
  'matching', (SELECT value FROM matching),
  'daily', (SELECT value FROM daily),
  'unseenFilms', (SELECT value FROM unseen_films),
  'searches', (SELECT value FROM searches),
  'funnel', (SELECT value FROM funnel),
  'safety', (SELECT value FROM safety)
);
$$;

REVOKE ALL ON FUNCTION public.admin_insights(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_insights(integer) TO service_role;
