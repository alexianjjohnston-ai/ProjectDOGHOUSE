-- Core schema. Money is always BIGINT minor units (cents). Balances can never go negative.

CREATE TABLE users (
  id              BIGSERIAL PRIMARY KEY,
  username        TEXT NOT NULL CHECK (username ~ '^[A-Za-z0-9_]{3,20}$'),
  email           TEXT,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  kyc_status      TEXT NOT NULL DEFAULT 'none' CHECK (kyc_status IN ('none', 'pending', 'verified', 'rejected')),
  self_excluded_until TIMESTAMPTZ,
  failed_logins   INT NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_lower ON users (lower(username));
CREATE UNIQUE INDEX users_email_lower ON users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE sessions (
  token_hash  BYTEA PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token  TEXT NOT NULL,
  ip          TEXT,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE wallets (
  user_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  currency  TEXT NOT NULL,
  balance   BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  PRIMARY KEY (user_id, currency)
);

-- Append-only ledger: every balance change has exactly one row.
CREATE TABLE ledger (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id),
  currency      TEXT NOT NULL,
  amount        BIGINT NOT NULL,
  balance_after BIGINT NOT NULL CHECK (balance_after >= 0),
  kind          TEXT NOT NULL CHECK (kind IN ('bet', 'win', 'deposit', 'withdrawal_hold', 'withdrawal_refund', 'adjustment')),
  ref_type      TEXT,
  ref_id        BIGINT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ledger_user_time ON ledger (user_id, created_at DESC);

CREATE TABLE seeds (
  id               BIGSERIAL PRIMARY KEY,
  user_id          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  server_seed      TEXT NOT NULL,
  server_seed_hash TEXT NOT NULL,
  client_seed      TEXT NOT NULL,
  nonce            BIGINT NOT NULL DEFAULT 0,
  active           BOOLEAN NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  revealed_at      TIMESTAMPTZ
);
CREATE UNIQUE INDEX seeds_one_active ON seeds (user_id) WHERE active;

CREATE TABLE bets (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  game        TEXT NOT NULL,
  currency    TEXT NOT NULL,
  amount      BIGINT NOT NULL CHECK (amount > 0),
  payout      BIGINT NOT NULL CHECK (payout >= 0),
  multiplier  NUMERIC(14, 4) NOT NULL,
  seed_id     BIGINT NOT NULL REFERENCES seeds(id),
  nonce       BIGINT NOT NULL,
  params      JSONB NOT NULL DEFAULT '{}',
  result      JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (seed_id, nonce)
);
CREATE INDEX bets_user_time ON bets (user_id, created_at DESC);
CREATE INDEX bets_time ON bets (created_at DESC);

CREATE TABLE mines_rounds (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  currency    TEXT NOT NULL,
  amount      BIGINT NOT NULL CHECK (amount > 0),
  mines       INT NOT NULL,
  mine_positions INT[] NOT NULL,
  revealed    INT[] NOT NULL DEFAULT '{}',
  seed_id     BIGINT NOT NULL REFERENCES seeds(id),
  nonce       BIGINT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'won', 'lost')),
  bet_id      BIGINT REFERENCES bets(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (seed_id, nonce)
);
CREATE UNIQUE INDEX mines_one_active ON mines_rounds (user_id) WHERE status = 'active';

CREATE TABLE deposits (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id),
  currency      TEXT NOT NULL,
  amount        BIGINT NOT NULL CHECK (amount > 0),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
  provider      TEXT NOT NULL,
  provider_ref  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX deposits_provider_ref ON deposits (provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX deposits_user_time ON deposits (user_id, created_at DESC);

CREATE TABLE withdrawals (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id),
  currency      TEXT NOT NULL,
  amount        BIGINT NOT NULL CHECK (amount > 0),
  destination   TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
  provider      TEXT NOT NULL,
  provider_ref  TEXT,
  decided_by    BIGINT REFERENCES users(id),
  note          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at    TIMESTAMPTZ
);
CREATE INDEX withdrawals_status ON withdrawals (status, created_at);

-- Responsible gaming limits. Lowering a limit applies at once; raising or removing one
-- only applies after a 24 hour cooling-off period (pending_* columns).
CREATE TABLE rg_limits (
  user_id              BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  daily_deposit        BIGINT,
  daily_loss           BIGINT,
  pending_daily_deposit BIGINT,
  pending_daily_loss    BIGINT,
  pending_clear_deposit BOOLEAN NOT NULL DEFAULT false,
  pending_clear_loss    BOOLEAN NOT NULL DEFAULT false,
  pending_effective_at TIMESTAMPTZ
);

CREATE TABLE audit_log (
  id         BIGSERIAL PRIMARY KEY,
  actor_id   BIGINT REFERENCES users(id),
  action     TEXT NOT NULL,
  target     TEXT,
  details    JSONB NOT NULL DEFAULT '{}',
  ip         TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_time ON audit_log (created_at DESC);
