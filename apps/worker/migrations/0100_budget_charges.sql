-- 訂閱等固定扣款的時間表：[{name, date, everyMonths, paidFrom}]，用來顯示下一筆扣款。
ALTER TABLE budget_pots ADD COLUMN charges TEXT NOT NULL DEFAULT '[]';
