ALTER TABLE players ADD COLUMN password_hash TEXT;
CREATE INDEX sessions_player ON sessions(player);
CREATE INDEX recovery_player ON recovery(player);
