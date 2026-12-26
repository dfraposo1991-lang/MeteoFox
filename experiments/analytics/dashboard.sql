-- Private D1 console ONLY (owner of separate MeteoFox Analytics account).
-- Never export digests, raw rows or public dashboard. UTC periods.
-- Historical figures are sessions-day, not exact people or installed apps.
SELECT
 SUM(CASE WHEN day=date('now') THEN session_count ELSE 0 END) AS today,
 SUM(CASE WHEN day>=date('now','-6 day') THEN session_count ELSE 0 END) AS days_7,
 SUM(CASE WHEN day>=date('now','-29 day') THEN session_count ELSE 0 END) AS days_30,
 SUM(session_count) AS retained_sessions_days
FROM daily_sessions;

-- Country ranking last 7 days (suppress small cells).
WITH countries AS (
 SELECT country,SUM(session_count) AS sessions
 FROM daily_sessions WHERE day>=date('now','-6 day') GROUP BY country
), grouped AS (
 SELECT CASE WHEN sessions<5 THEN 'OTHER' ELSE country END AS country,sessions FROM countries
)
SELECT country,SUM(sessions) AS sessions FROM grouped GROUP BY country ORDER BY sessions DESC;

SELECT feature, SUM(session_count) AS sessions
FROM daily_features WHERE day>=date('now','-6 day')
GROUP BY feature ORDER BY sessions DESC,feature ASC;

SELECT platform,SUM(session_count) AS sessions
FROM daily_sessions WHERE day>=date('now','-6 day')
GROUP BY platform ORDER BY sessions DESC;

SELECT day,SUM(session_count) AS sessions
FROM daily_sessions GROUP BY day ORDER BY day DESC LIMIT 30;

-- Last 5 minutes, not exact people online; may temporarily double-count
-- sessions spanning midnight if both day digests are active.
SELECT platform,COUNT(*) AS active_sessions
FROM sessions_today WHERE last_seen>=unixepoch('now')-300
GROUP BY platform ORDER BY active_sessions DESC;

-- Budget guard diagnostics (no user rows)
SELECT day,mutations,6000 AS cap FROM daily_budget ORDER BY day DESC;
