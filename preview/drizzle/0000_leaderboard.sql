CREATE TABLE leg (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  club_id TEXT NOT NULL,
  day_key TEXT,
  created_at INTEGER NOT NULL,
  finished_at INTEGER,
  version INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  points INTEGER,
  UNIQUE (user_id, day_key),
  CHECK (points BETWEEN 0 AND 50)
);
--> statement-breakpoint
CREATE INDEX leg_user_history ON leg (user_id, created_at DESC);
