-- 完整存款帳號，只供資產頁「顯示完整帳號」使用；MCP list_accounts 與預算 API 不回傳。
-- sourceId 已含完整帳號的來源不必寫入；以雜湊識別帳戶的來源（台新、永豐）由同步寫入。
ALTER TABLE bank_accounts ADD COLUMN account_number TEXT;
