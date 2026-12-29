-- 國泰信用卡明細以負數表示繳款與退款，先前寫成支出；改回正數。source_id 保留官方原始正負號。
UPDATE bank_transactions
SET amount = -amount
WHERE connector_id = 'cathaybk'
  AND amount < 0
  AND source_id LIKE '%:credit:cathaybk:main:-%';
