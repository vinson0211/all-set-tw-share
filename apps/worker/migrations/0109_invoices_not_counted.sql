-- 花費以刷卡、扣款與提款為準；沒配對到交易的發票只供查看，避免重複計算，也不必猜是誰的花費。
UPDATE invoices SET excluded_from_calculation = 1;
