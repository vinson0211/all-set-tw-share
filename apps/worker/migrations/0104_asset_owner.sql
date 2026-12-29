-- 資產是誰的：me、family、wife 或 cc。
ALTER TABLE manual_assets ADD COLUMN owner TEXT NOT NULL DEFAULT 'me';
-- 券商帳戶是哪位家人的；NULL 表示只追蹤、不屬於任何分頁。
ALTER TABLE tracked_only_assets ADD COLUMN owner TEXT;
