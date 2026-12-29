-- 手動資產可選填銀行代碼／Routing Number 與完整帳號，供資產頁顯示與複製。
ALTER TABLE manual_assets ADD COLUMN bank_code TEXT;
ALTER TABLE manual_assets ADD COLUMN account_number TEXT;
