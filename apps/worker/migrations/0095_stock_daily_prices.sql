-- 個股每日收盤價，用於把集保的歷史總市值拆回各券商帳戶。
CREATE TABLE stock_daily_prices (
  symbol TEXT NOT NULL,
  date TEXT NOT NULL,
  close REAL NOT NULL,
  PRIMARY KEY (symbol, date)
) WITHOUT ROWID;

CREATE TABLE stock_price_fetches (
  symbol TEXT NOT NULL PRIMARY KEY,
  fetched_at TEXT NOT NULL
);
