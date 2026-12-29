-- 信用卡專區：同一個銀行帳戶底下可能有好幾張卡，也可能是沒有接上的卡。
-- 卡面圖片縮小後以 data URL 保存，讀取預算時不一起回傳。
CREATE TABLE budget_cards (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL CHECK (length(trim(owner)) > 0),
  name TEXT NOT NULL,
  account_id TEXT,
  last4 TEXT,
  bill TEXT,
  image TEXT,
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
