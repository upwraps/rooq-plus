-- D1 database rooq-evals (binding EVALS): the shared engine result cache behind functions/api/evals.ts
-- served results: key "engine|nodes|multipv|fen", value a PosEval as JSON
CREATE TABLE IF NOT EXISTS evals (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;
-- results waiting for a second sender to agree: w = 6-hex-digit salted hash of the sender's IP (or /64), d = day; deleted after a week
CREATE TABLE IF NOT EXISTS cand (k TEXT NOT NULL, w TEXT NOT NULL, v TEXT NOT NULL, d INTEGER NOT NULL, PRIMARY KEY (k, w)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS cand_d ON cand (d);
-- rate limit buckets: salted hash of IP + hour + kind, request count; rows older than two hours are deleted
CREATE TABLE IF NOT EXISTS rl (b TEXT PRIMARY KEY, h INTEGER NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS rl_h ON rl (h);
