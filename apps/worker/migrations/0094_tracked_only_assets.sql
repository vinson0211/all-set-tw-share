-- 使用者標記為「只追蹤」的帳戶（例如家人掛名的資金）：照常同步與顯示，但不計入淨資產與收支。
CREATE TABLE tracked_only_assets (
  kind TEXT NOT NULL CHECK (kind IN ('bank', 'broker')),
  ref TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (kind, ref)
);

-- 銀行帳戶的標記會影響收支計算，需重算已發布的交易結果。
CREATE TRIGGER invalidate_results_tracked_only_assets_insert
AFTER INSERT ON tracked_only_assets
WHEN NEW.kind = 'bank'
BEGIN
  UPDATE bank_result_state SET revision = revision + 1, dirty_from = ''
  WHERE id = 1;
END;

CREATE TRIGGER invalidate_results_tracked_only_assets_delete
AFTER DELETE ON tracked_only_assets
WHEN OLD.kind = 'bank'
BEGIN
  UPDATE bank_result_state SET revision = revision + 1, dirty_from = ''
  WHERE id = 1;
END;
