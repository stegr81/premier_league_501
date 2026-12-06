CREATE TABLE daily_challenge (
  day_key TEXT PRIMARY KEY NOT NULL,
  snapshot_id TEXT NOT NULL,
  club_json TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE appearance_report (
  leg_id TEXT NOT NULL,
  throw_index INTEGER NOT NULL,
  club_id TEXT NOT NULL,
  player TEXT NOT NULL,
  appearances INTEGER NOT NULL,
  snapshot_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (leg_id, throw_index)
);
--> statement-breakpoint
CREATE TABLE api_rate_window (
  subject TEXT PRIMARY KEY NOT NULL,
  minute INTEGER NOT NULL,
  requests INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX api_rate_window_minute ON api_rate_window (minute);
