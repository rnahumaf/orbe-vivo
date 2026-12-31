CREATE TABLE nival3d_orbe (
  player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  spent INTEGER NOT NULL,
  turn INTEGER NOT NULL,
  ready INTEGER NOT NULL,
  mind TEXT NOT NULL CHECK (json_valid(mind) AND length(mind) <= 8192)
) STRICT;
