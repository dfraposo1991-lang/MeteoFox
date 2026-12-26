"""Execute only against local in-memory SQLite (no Cloudflare connection)."""
import sqlite3
from pathlib import Path
db=sqlite3.connect(":memory:")
db.executescript(Path(__file__).with_name("schema.sql").read_text())
day="2026-12-26"
country="PT"; platform="browser"; digest="a"*64; now=1798286400
add_session="INSERT INTO sessions_today(day,digest,country,platform,last_seen) VALUES(?,?,?,?,?) ON CONFLICT(day,digest) DO NOTHING"
touch="UPDATE sessions_today SET last_seen=? WHERE day=? AND digest=? AND last_seen<=?"
add_feature="INSERT INTO features_seen_today(day,digest,feature,platform) SELECT ?,?,?,platform FROM sessions_today WHERE day=? AND digest=? ON CONFLICT(day,digest) DO NOTHING"
import hashlib
def feature_args(session_id,feature):
 return day,hashlib.sha256((session_id+feature).encode()).hexdigest(),feature,day,session_id
with db:
 db.execute(add_session,(day,digest,country,platform,now))
 db.execute(add_feature,feature_args(digest,"map"))
 db.execute(add_session,(day,digest,"US","pwa",now+1))
 db.execute(add_feature,feature_args(digest,"map"))
 db.execute(touch,(now+239,day,digest,now-1))
assert db.execute("SELECT country,platform,session_count FROM daily_sessions").fetchall()==[("PT","browser",1)]
assert db.execute("SELECT feature,platform,session_count FROM daily_features").fetchall()==[("map","browser",1)]
assert db.execute("SELECT last_seen FROM sessions_today").fetchone()==(now,)
assert db.execute("SELECT mutations FROM daily_budget").fetchone()==(2,)
with db:
 db.execute(touch,(now+240,day,digest,now))
 db.execute(add_feature,feature_args(digest,"radar"))
assert db.execute("SELECT last_seen FROM sessions_today").fetchone()==(now+240,)
assert db.execute("SELECT mutations FROM daily_budget").fetchone()==(4,)
assert db.execute("SELECT SUM(session_count) FROM daily_features").fetchone()==(2,)
assert db.execute("SELECT COUNT(*) FROM features_seen_today f JOIN sessions_today s ON f.day=s.day AND f.digest=s.digest").fetchone()==(0,)
# Use separate in-memory DB to measure jitter case with exact same schema:
# pulse at t=1,240,480. At t=302 (and 541) the tab is still active.
presence_db=sqlite3.connect(":memory:")
presence_db.executescript(Path(__file__).with_name("schema.sql").read_text())
elapsed=(1,240,480)
for i,t in enumerate(elapsed):
 with presence_db:
  presence_db.execute(add_session,(day,digest,country,platform,now+t))
  presence_db.execute(touch,(now+t,day,digest,now+t-180))
 assert presence_db.execute("SELECT last_seen FROM sessions_today").fetchone()==(now+t,)
 assert presence_db.execute("SELECT mutations FROM daily_budget").fetchone()==(i+1,)
 if i in (1,2):
  assert presence_db.execute("SELECT COUNT(*) FROM sessions_today WHERE last_seen>=?",(now+t+62-300,)).fetchone()==(1,)
# Feature-only requests still use 240s threshold, including repeated feature actions.
with presence_db:
 presence_db.execute(touch,(now+600,day,digest,now+600-240))
assert presence_db.execute("SELECT last_seen FROM sessions_today").fetchone()==(now+480,)
assert presence_db.execute("SELECT mutations FROM daily_budget").fetchone()==(3,)
presence_db.close()
# Force a near-cap scenario and prove failed batch rolls back first insert as well.
with db:
 db.execute("UPDATE daily_budget SET mutations=5999 WHERE day=?",(day,))
try:
 with db:
  db.execute(add_session,(day,"b"*64,"GB","pwa",now+300))
  db.execute(add_feature,feature_args("b"*64,"map"))
except sqlite3.IntegrityError as e:
 assert "analytics_daily_cap" in str(e)
else:
 raise AssertionError("budget failed open")
assert db.execute("SELECT mutations FROM daily_budget").fetchone()==(5999,)
assert db.execute("SELECT COUNT(*) FROM sessions_today").fetchone()==(1,)
assert db.execute("SELECT SUM(session_count) FROM daily_sessions").fetchone()==(1,)
with db:
 db.execute(add_feature,feature_args(digest,"satellite"))
 db.execute(add_feature,feature_args(digest,"satellite")) # duplicates allowed, no new changes
assert db.execute("SELECT mutations FROM daily_budget").fetchone()==(6000,)
try:
 with db:
  db.execute(touch,(now+480,day,digest,now+240))
except sqlite3.IntegrityError as e:
 assert "analytics_daily_cap" in str(e)
else:
 raise AssertionError("presence exceed cap")
assert db.execute("SELECT last_seen FROM sessions_today").fetchone()==(now+240,)
# Cleanup respects retention and preserves aggregate.
with db:
 db.execute("DELETE FROM sessions_today WHERE day<?",("2026-12-27",))
 db.execute("DELETE FROM features_seen_today WHERE day<?",("2026-12-27",))
 db.execute("DELETE FROM daily_budget WHERE day<?",("2026-12-27",))
assert db.execute("SELECT COUNT(*) FROM sessions_today").fetchone()==(0,)
assert db.execute("SELECT COUNT(*) FROM features_seen_today").fetchone()==(0,)
assert db.execute("SELECT SUM(session_count) FROM daily_sessions").fetchone()==(1,)
assert db.execute("SELECT SUM(session_count) FROM daily_features").fetchone()==(3,)
print("Analytics SQLite tests passed: aggregate dedupe, first country/platform, throttle, atomic budget rollback, cap and purge")
