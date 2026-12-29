-- 分享版：預算與資產分頁由使用者自己新增，全新安裝只有「我的」。
CREATE TABLE budget_owners (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(trim(id)) > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('personal', 'shared')),
  sort_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO budget_owners (id, name, kind, sort_order, created_at, updated_at)
VALUES ('me', '我的', 'personal', 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
