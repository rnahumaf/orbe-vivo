-- Valores em milionésimos de real. Os mundos não possuem nem restauram saldo.
CREATE TABLE ai_credit (
  ref TEXT PRIMARY KEY,
  player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK(source IN ('grant','mercadopago')),
  amount INTEGER NOT NULL CHECK(amount > 0),
  confirmed INTEGER NOT NULL DEFAULT 0 CHECK(confirmed BETWEEN 0 AND amount),
  payment TEXT UNIQUE,
  updated INTEGER NOT NULL
) STRICT;
CREATE INDEX ai_credit_player ON ai_credit(player, confirmed);

ALTER TABLE nival3d_orbe ADD COLUMN used_brl INTEGER NOT NULL DEFAULT 0 CHECK(used_brl >= 0);
ALTER TABLE nival3d_orbe ADD COLUMN credit_ref TEXT;

CREATE TABLE ai_usage (
  ref TEXT PRIMARY KEY,
  player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  turn INTEGER NOT NULL,
  created INTEGER NOT NULL,
  rate INTEGER NOT NULL CHECK(rate > 0),
  held INTEGER NOT NULL CHECK(held > 0),
  cost_usd INTEGER CHECK(cost_usd >= 0 AND cost_usd * rate <= held),
  UNIQUE(player, turn)
) STRICT;
