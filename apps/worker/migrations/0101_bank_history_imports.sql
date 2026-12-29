-- 使用者從銀行下載的較早明細：匯入的交易寫進原帳戶，這裡記錄資料完整到哪一天。
CREATE TABLE bank_history_imports (
  account_id TEXT NOT NULL PRIMARY KEY REFERENCES bank_accounts (id) ON DELETE CASCADE,
  covered_from TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 走勢起點可能因匯入而提早，記錄收盤價已抓到哪一天，才知道要不要往前補。
ALTER TABLE stock_price_fetches ADD COLUMN fetched_from TEXT;
