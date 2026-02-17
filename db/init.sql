-- IPS Microservices - PostgreSQL Schema
-- Run on first start via docker-entrypoint-initdb.d

-- Transactions (created by Intake, updated by Validation and Ledger)
CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY,
  type VARCHAR(10) NOT NULL CHECK (type IN ('P2P', 'P2M')),
  payer_id VARCHAR(64) NOT NULL,
  payee_id VARCHAR(64) NOT NULL,
  amount DECIMAL(18,2) NOT NULL CHECK (amount > 0),
  channel VARCHAR(10) NOT NULL CHECK (channel IN ('APP', 'USSD')),
  status VARCHAR(20) NOT NULL DEFAULT 'RECEIVED',
  reason_code VARCHAR(32),
  reason_text TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_transactions_requested_at ON transactions(requested_at);
CREATE INDEX IF NOT EXISTS idx_transactions_payer_id ON transactions(payer_id);

-- Event timeline / audit (written by Validation and Ledger)
CREATE TABLE IF NOT EXISTS txn_events (
  id SERIAL PRIMARY KEY,
  txn_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  event_type VARCHAR(32) NOT NULL,
  payload_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_txn_events_txn_id ON txn_events(txn_id);

-- Wallet accounts (Ledger service)
CREATE TABLE IF NOT EXISTS wallet_accounts (
  account_id VARCHAR(64) PRIMARY KEY,
  balance DECIMAL(18,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ledger entries (Ledger service)
CREATE TABLE IF NOT EXISTS ledger_entries (
  id SERIAL PRIMARY KEY,
  txn_id UUID NOT NULL REFERENCES transactions(id),
  account_id VARCHAR(64) NOT NULL REFERENCES wallet_accounts(account_id),
  dr_cr CHAR(2) NOT NULL CHECK (dr_cr IN ('DR', 'CR')),
  amount DECIMAL(18,2) NOT NULL CHECK (amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_txn_id ON ledger_entries(txn_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account_id ON ledger_entries(account_id);

-- Notifications (Notification service) - idempotency via unique (txn_id, outcome_type)
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  txn_id UUID NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  outcome_type VARCHAR(20) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'CREATED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(txn_id, outcome_type)
);

CREATE INDEX IF NOT EXISTS idx_notifications_txn_id ON notifications(txn_id);

-- Seed a few wallet accounts for testing (optional)
INSERT INTO wallet_accounts (account_id, balance) VALUES
  ('user-001', 10000.00),
  ('user-002', 5000.00),
  ('merchant-001', 0.00)
ON CONFLICT (account_id) DO NOTHING;
