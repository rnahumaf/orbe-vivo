ALTER TABLE players ADD COLUMN room TEXT NOT NULL DEFAULT 'aurora-v1';
CREATE INDEX players_room ON players(room);

CREATE TABLE recovery (
  digest TEXT PRIMARY KEY,
  player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
) STRICT;
