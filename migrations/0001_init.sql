-- Bug Slicer Booth Game - Cloudflare D1 Schema

CREATE TABLE IF NOT EXISTS queue (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  joined_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_queue_joined_at ON queue (joined_at ASC);

CREATE TABLE IF NOT EXISTS leaderboard (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,
  bugs_sliced INTEGER NOT NULL DEFAULT 0,
  max_combo INTEGER NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'Nice Try!',
  timestamp INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_rank
  ON leaderboard (score DESC, timestamp ASC);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  slice_velocity_threshold INTEGER NOT NULL DEFAULT 480,
  game_duration_sec INTEGER NOT NULL DEFAULT 35,
  spawn_rate_multiplier REAL NOT NULL DEFAULT 1.0,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO settings (
  id,
  slice_velocity_threshold,
  game_duration_sec,
  spawn_rate_multiplier,
  updated_at
) VALUES (1, 480, 35, 1.0, 0);
