ALTER TABLE nival3d_orbe ADD COLUMN history TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(history) AND json_type(history) = 'array' AND length(history) <= 131072);
ALTER TABLE nival3d_checkpoints ADD COLUMN history TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(history) AND json_type(history) = 'array' AND length(history) <= 131072);
