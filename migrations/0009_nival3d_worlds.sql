ALTER TABLE nival3d ADD COLUMN world INTEGER NOT NULL DEFAULT 1;
ALTER TABLE nival3d ADD COLUMN next_world INTEGER NOT NULL DEFAULT 2;
ALTER TABLE nival3d ADD COLUMN generation TEXT NOT NULL DEFAULT '';
ALTER TABLE nival3d ADD COLUMN landing TEXT CHECK (landing IS NULL OR json_valid(landing));

CREATE TABLE nival3d_checkpoints (
  player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  world INTEGER NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 48),
  saved_at INTEGER NOT NULL,
  actions TEXT NOT NULL CHECK (json_valid(actions) AND length(actions) <= 4096),
  landing TEXT NOT NULL CHECK (json_valid(landing) AND length(landing) <= 256),
  mind TEXT NOT NULL CHECK (json_valid(mind) AND length(mind) <= 8192),
  PRIMARY KEY (player, id)
) STRICT;
CREATE INDEX nival3d_recent ON nival3d_checkpoints(player, saved_at DESC);
