-- 玉山的「證交款」與複委託款項是買賣股票的錢，結購／結售是自己的錢換幣別，都不是收入或支出。
INSERT OR IGNORE INTO classification_rules
  (id, category_id, target_type, field, operator, pattern, priority, enabled, is_system, source, description, created_at, updated_at, excluded_from_calculation)
VALUES
  ('system:bank:brokerage-funds', 'investment', 'bank_transaction', 'description', 'regex', '^(?!.*(?:股息|股利|配息|手續費|處理費|交易費|利息)).*(?:證交款|複委託)', 107, 1, 1, 'system', '證交款與複委託款項（排除計算）', '2026-12-27T00:00:00.000Z', '2026-12-27T00:00:00.000Z', 1),
  ('system:bank:currency-exchange', 'transfer', 'bank_transaction', 'description', 'regex', '^(?!.*(?:手續費|處理費)).*(?:結購|結售)', 107, 1, 1, 'system', '結購與結售外幣（排除計算）', '2026-12-27T00:00:00.000Z', '2026-12-27T00:00:00.000Z', 1);
