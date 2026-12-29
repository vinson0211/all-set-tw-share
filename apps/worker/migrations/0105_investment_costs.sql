-- 使用者填的持股成本；集保不提供買進價格。之後的買賣由 features/investments/cost.ts 接著算。
CREATE TABLE investment_costs (
  broker_no TEXT NOT NULL,
  broker_account TEXT NOT NULL,
  symbol TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  cost REAL NOT NULL CHECK (cost > 0),
  as_of_date TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (broker_no, broker_account, symbol)
);
