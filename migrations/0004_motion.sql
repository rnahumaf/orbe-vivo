ALTER TABLE measurements ADD COLUMN pose_count INTEGER;
ALTER TABLE measurements ADD COLUMN pose_p95_ms REAL;
ALTER TABLE measurements ADD COLUMN pose_pauses INTEGER;
ALTER TABLE measurements ADD COLUMN captures INTEGER;
ALTER TABLE measurements ADD COLUMN render_p95_ms REAL;
