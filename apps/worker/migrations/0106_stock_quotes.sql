-- 盤中股價；集保庫存只有前一個交易日的收盤價。每檔只留最新一筆。
CREATE TABLE stock_quotes (
  symbol TEXT NOT NULL PRIMARY KEY,
  price REAL NOT NULL CHECK (price > 0),
  previous_close REAL,
  quoted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
