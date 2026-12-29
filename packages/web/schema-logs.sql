-- rooq-logs (D1): bug reports and automatic error reports from the app (functions/api/log.ts), kept 14 days.
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  who TEXT NOT NULL,
  -- salted hash of the IP (the per-network limit); added 20 Nov 2026: ALTER TABLE reports ADD COLUMN net TEXT
  net TEXT,
  session TEXT,
  page TEXT,
  build TEXT,
  ua TEXT,
  w INTEGER,
  h INTEGER,
  note TEXT,
  events TEXT
);
CREATE INDEX IF NOT EXISTS reports_at ON reports (at);
CREATE INDEX IF NOT EXISTS reports_who ON reports (who, at);
CREATE INDEX IF NOT EXISTS reports_net ON reports (net, at);
