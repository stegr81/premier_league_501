CREATE TABLE google_activity (
  user_id TEXT PRIMARY KEY NOT NULL,
  last_active_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX google_activity_last_active ON google_activity (last_active_at, user_id);
--> statement-breakpoint
INSERT INTO google_activity (user_id, last_active_at)
SELECT user_id, MAX(active_at) FROM (
  SELECT user_id, COALESCE(finished_at, created_at) AS active_at
  FROM leg WHERE user_id LIKE 'google:%'
  UNION ALL
  SELECT user_id, expires_at - 2592000000 AS active_at
  FROM google_session WHERE user_id LIKE 'google:%'
) GROUP BY user_id;
