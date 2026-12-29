-- 複委託買的美股；集保沒有，券商也沒有可以自動查的管道，由使用者填股數與成本。
CREATE TABLE us_stock_holdings (
  broker_no TEXT NOT NULL,
  broker_account TEXT NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  cost REAL NOT NULL CHECK (cost > 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (broker_no, broker_account, symbol)
);
