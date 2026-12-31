CREATE TABLE nival3d (
  player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  actions TEXT NOT NULL CHECK (json_valid(actions) AND length(actions) <= 4096)
) STRICT;
