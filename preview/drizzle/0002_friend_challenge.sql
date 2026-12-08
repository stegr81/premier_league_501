CREATE TABLE friend_challenge (
  id TEXT PRIMARY KEY NOT NULL,
  origin_leg_id TEXT NOT NULL UNIQUE,
  host_id TEXT NOT NULL,
  guest_id TEXT,
  club_id TEXT NOT NULL,
  snapshot_id TEXT NOT NULL,
  starting_score INTEGER NOT NULL CHECK (starting_score IN (301, 501)),
  club_json TEXT NOT NULL,
  host_result TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE unranked_roster (
  club_id TEXT NOT NULL,
  snapshot_id TEXT NOT NULL,
  club_json TEXT NOT NULL,
  PRIMARY KEY (club_id, snapshot_id)
);
