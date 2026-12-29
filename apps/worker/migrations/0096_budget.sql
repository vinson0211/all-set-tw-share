-- 預算：發薪前先分配，之後由交易即時算出各項目還剩多少。
CREATE TABLE budget_pots (
  id TEXT NOT NULL PRIMARY KEY,
  owner TEXT NOT NULL CHECK (length(trim(owner)) > 0),
  bucket TEXT NOT NULL CHECK (bucket IN ('income', 'fixed', 'saving', 'family', 'daily')),
  name TEXT NOT NULL,
  account_id TEXT,
  to_account_id TEXT,
  to_label TEXT,
  day_of_month INTEGER CHECK (day_of_month BETWEEN 1 AND 31),
  target INTEGER CHECK (target > 0),
  category_ids TEXT NOT NULL DEFAULT '[]',
  keywords TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE budget_allocations (
  pot_id TEXT NOT NULL REFERENCES budget_pots (id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (pot_id, month)
);

CREATE TABLE budget_moves (
  id TEXT NOT NULL PRIMARY KEY,
  month TEXT NOT NULL,
  from_pot_id TEXT NOT NULL REFERENCES budget_pots (id) ON DELETE CASCADE,
  to_pot_id TEXT NOT NULL REFERENCES budget_pots (id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at TEXT NOT NULL
);

CREATE TABLE budget_assignments (
  transaction_id TEXT NOT NULL PRIMARY KEY,
  pot_id TEXT REFERENCES budget_pots (id) ON DELETE CASCADE,
  updated_at TEXT NOT NULL
);

CREATE TABLE budget_accounts (
  account_id TEXT NOT NULL PRIMARY KEY,
  owner TEXT NOT NULL CHECK (length(trim(owner)) > 0),
  purpose TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE budget_settings (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE budget_alerts (
  pot_id TEXT NOT NULL REFERENCES budget_pots (id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('low', 'empty')),
  sent_at TEXT NOT NULL,
  PRIMARY KEY (pot_id, month, level)
);
