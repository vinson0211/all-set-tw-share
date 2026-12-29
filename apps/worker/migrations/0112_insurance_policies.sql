CREATE TABLE insurance_policies (
  id TEXT PRIMARY KEY NOT NULL,
  insurer TEXT NOT NULL,
  policy_name TEXT NOT NULL,
  policy_number_last4 TEXT,
  insured_member TEXT NOT NULL,
  policyholder TEXT,
  categories_json TEXT NOT NULL DEFAULT '[]',
  annual_premium INTEGER NOT NULL DEFAULT 0,
  billing_cycle TEXT NOT NULL DEFAULT 'annual',
  due_month INTEGER,
  due_day INTEGER,
  payment_account TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  effective_date TEXT,
  maturity_date TEXT,
  coverage_summary TEXT,
  riders_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (annual_premium >= 0),
  CHECK (billing_cycle IN ('annual', 'semiannual', 'quarterly', 'monthly', 'paid_up', 'one_time')),
  CHECK (status IN ('active', 'paid_up', 'pending_cancel', 'pending_change', 'expired')),
  CHECK (due_month IS NULL OR (due_month >= 1 AND due_month <= 12)),
  CHECK (due_day IS NULL OR (due_day >= 1 AND due_day <= 31))
);

CREATE INDEX idx_insurance_policies_member
  ON insurance_policies(insured_member);

CREATE INDEX idx_insurance_policies_status
  ON insurance_policies(status);
