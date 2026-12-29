-- 保費由哪個分頁付；值是分頁識別碼。
ALTER TABLE insurance_policies ADD COLUMN payer TEXT NOT NULL DEFAULT 'me'
  CHECK (length(trim(payer)) > 0);
