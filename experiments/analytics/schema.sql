-- Isolated analytics schema. Never apply to aviation or weather database.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS daily_budget (
 day TEXT PRIMARY KEY, mutations INTEGER NOT NULL CHECK(mutations BETWEEN 0 AND 6000)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS daily_sessions (
 day TEXT NOT NULL, country TEXT NOT NULL, platform TEXT NOT NULL,
 session_count INTEGER NOT NULL CHECK(session_count>=0),
 PRIMARY KEY(day,country,platform)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS daily_features (
 day TEXT NOT NULL, feature TEXT NOT NULL, platform TEXT NOT NULL,
 session_count INTEGER NOT NULL CHECK(session_count>=0),
 PRIMARY KEY(day,feature,platform)
) WITHOUT ROWID;
-- Ephemeral digest only. No raw tokens, IP, URLs or activity timeline.
CREATE TABLE IF NOT EXISTS sessions_today (
 day TEXT NOT NULL, digest TEXT NOT NULL, country TEXT NOT NULL,
 platform TEXT NOT NULL, last_seen INTEGER NOT NULL,
 PRIMARY KEY(day,digest)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS sessions_active ON sessions_today(last_seen,platform);
CREATE TABLE IF NOT EXISTS features_seen_today (
 day TEXT NOT NULL, digest TEXT NOT NULL, feature TEXT NOT NULL,
 platform TEXT NOT NULL, PRIMARY KEY(day,digest)
 -- digest uses a separate HMAC namespace per feature; cannot be joined to sessions.
) WITHOUT ROWID;

-- Budget checked and incremented transactionally. A duplicate INSERT is
-- ignored, not counted or allowed to change country/platform. No read-before-write race.
CREATE TRIGGER IF NOT EXISTS session_budget BEFORE INSERT ON sessions_today
WHEN NOT EXISTS(SELECT 1 FROM sessions_today WHERE day=NEW.day AND digest=NEW.digest)
 AND COALESCE((SELECT mutations FROM daily_budget WHERE day=NEW.day),0)>=6000
BEGIN SELECT RAISE(ABORT,'analytics_daily_cap'); END;
CREATE TRIGGER IF NOT EXISTS session_added AFTER INSERT ON sessions_today
BEGIN
 INSERT INTO daily_budget(day,mutations) VALUES(NEW.day,1)
 ON CONFLICT(day) DO UPDATE SET mutations=mutations+1;
 INSERT INTO daily_sessions(day,country,platform,session_count)
 VALUES(NEW.day,NEW.country,NEW.platform,1)
 ON CONFLICT(day,country,platform) DO UPDATE SET session_count=session_count+1;
END;
CREATE TRIGGER IF NOT EXISTS presence_budget BEFORE UPDATE OF last_seen ON sessions_today
WHEN NEW.last_seen > OLD.last_seen
 AND COALESCE((SELECT mutations FROM daily_budget WHERE day=OLD.day),0)>=6000
BEGIN SELECT RAISE(ABORT,'analytics_daily_cap'); END;
CREATE TRIGGER IF NOT EXISTS presence_changed AFTER UPDATE OF last_seen ON sessions_today
WHEN NEW.last_seen > OLD.last_seen
BEGIN
 INSERT INTO daily_budget(day,mutations) VALUES(OLD.day,1)
 ON CONFLICT(day) DO UPDATE SET mutations=mutations+1;
END;
CREATE TRIGGER IF NOT EXISTS feature_budget BEFORE INSERT ON features_seen_today
WHEN NOT EXISTS(SELECT 1 FROM features_seen_today WHERE day=NEW.day AND digest=NEW.digest)
 AND COALESCE((SELECT mutations FROM daily_budget WHERE day=NEW.day),0)>=6000
BEGIN SELECT RAISE(ABORT,'analytics_daily_cap'); END;
CREATE TRIGGER IF NOT EXISTS feature_added AFTER INSERT ON features_seen_today
BEGIN
 INSERT INTO daily_budget(day,mutations) VALUES(NEW.day,1)
 ON CONFLICT(day) DO UPDATE SET mutations=mutations+1;
 INSERT INTO daily_features(day,feature,platform,session_count)
 VALUES(NEW.day,NEW.feature,NEW.platform,1)
 ON CONFLICT(day,feature,platform) DO UPDATE SET session_count=session_count+1;
END;
