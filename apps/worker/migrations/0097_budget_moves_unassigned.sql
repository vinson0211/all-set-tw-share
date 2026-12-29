-- 調撥的來源可以是某個項目，也可以是某個分頁還沒分配的錢。
CREATE TABLE budget_moves_next (
  id TEXT NOT NULL PRIMARY KEY,
  month TEXT NOT NULL,
  from_pot_id TEXT REFERENCES budget_pots (id) ON DELETE CASCADE,
  from_owner TEXT CHECK (from_owner IS NULL OR length(trim(from_owner)) > 0),
  to_pot_id TEXT NOT NULL REFERENCES budget_pots (id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at TEXT NOT NULL,
  CHECK ((from_pot_id IS NULL) <> (from_owner IS NULL))
);

INSERT INTO budget_moves_next (id, month, from_pot_id, to_pot_id, amount, created_at)
SELECT id, month, from_pot_id, to_pot_id, amount, created_at FROM budget_moves;

DROP TABLE budget_moves;
ALTER TABLE budget_moves_next RENAME TO budget_moves;
