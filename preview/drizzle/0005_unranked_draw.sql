CREATE TABLE unranked_draw (
  user_id TEXT NOT NULL,
  club_id TEXT NOT NULL,
  draw_count INTEGER NOT NULL,
  draw_order INTEGER NOT NULL,
  PRIMARY KEY (user_id, club_id)
);
