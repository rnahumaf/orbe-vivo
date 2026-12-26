CREATE TABLE measurements (
  bucket INTEGER NOT NULL,
  browser TEXT NOT NULL,
  mode TEXT NOT NULL,
  orientation TEXT NOT NULL,
  viewport_w INTEGER NOT NULL,
  viewport_h INTEGER NOT NULL,
  canvas_w INTEGER NOT NULL,
  canvas_h INTEGER NOT NULL,
  factor REAL NOT NULL,
  active_ms INTEGER NOT NULL,
  raf_count INTEGER NOT NULL,
  draw_count INTEGER NOT NULL,
  raf_fps REAL NOT NULL,
  draw_fps REAL NOT NULL,
  raf_p95_ms REAL,
  draw_p95_ms REAL,
  raf_pauses INTEGER NOT NULL,
  draw_pauses INTEGER NOT NULL
) STRICT;
CREATE INDEX measurements_time ON measurements(bucket);
