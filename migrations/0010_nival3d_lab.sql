ALTER TABLE nival3d ADD COLUMN lab TEXT NOT NULL DEFAULT '{"version":0,"samples":[]}'
  CHECK (json_valid(lab) AND length(lab) <= 65536);
ALTER TABLE nival3d_checkpoints ADD COLUMN lab TEXT NOT NULL DEFAULT '{"version":0,"samples":[]}'
  CHECK (json_valid(lab) AND length(lab) <= 65536);
