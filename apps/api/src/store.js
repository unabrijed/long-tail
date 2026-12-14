import pg from 'pg';
import { checkServerIdentity } from 'node:tls';
import { readFileSync } from 'node:fs';
export const db = process.env.DATABASE_URL
  ? new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 10000,
      ...(process.env.DATABASE_SSL_CA || process.env.DATABASE_SSL_CA_FILE
        ? {
            ssl: {
              ca: process.env.DATABASE_SSL_CA || readFileSync(process.env.DATABASE_SSL_CA_FILE, 'utf8'),
              servername: process.env.DATABASE_SSL_SERVERNAME,
              rejectUnauthorized: true,
              checkServerIdentity: (host, cert) =>
                checkServerIdentity(process.env.DATABASE_SSL_SERVERNAME || host, cert),
            },
          }
        : {}),
    })
  : null;
// pg removes failed idle clients before emitting this event. Let the next
// request reconnect without crashing the API or dumping connection details.
db?.on('error', (error) => {
  console.warn('Idle PostgreSQL connection lost', error.code || 'unknown');
});

export async function migrate() {
  if (!db) throw new Error('DATABASE_URL is required');
  await db.query(`
 SELECT pg_advisory_xact_lock(hashtext('bonsai:migrate'));
 CREATE TABLE IF NOT EXISTS bots(id uuid PRIMARY KEY, owner text NOT NULL, name text NOT NULL, pool text NOT NULL, strategy jsonb NOT NULL, status text NOT NULL DEFAULT 'stopped', state jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), heartbeat timestamptz, error text);
 CREATE TABLE IF NOT EXISTS decisions(id bigserial PRIMARY KEY,bot_id uuid NOT NULL REFERENCES bots(id),event_key text NOT NULL,payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(bot_id,event_key));
 CREATE TABLE IF NOT EXISTS agent_tokens(id uuid PRIMARY KEY,owner text NOT NULL,name text NOT NULL,hash text UNIQUE NOT NULL,scopes jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),revoked_at timestamptz);
 ALTER TABLE agent_tokens ADD COLUMN IF NOT EXISTS target jsonb;
 CREATE TABLE IF NOT EXISTS worker_health(id text PRIMARY KEY,heartbeat timestamptz NOT NULL);
 CREATE INDEX IF NOT EXISTS bots_owner_idx ON bots(owner);
 CREATE INDEX IF NOT EXISTS decisions_bot_idx ON decisions(bot_id,id DESC);
 CREATE INDEX IF NOT EXISTS bots_due_idx ON bots(heartbeat NULLS FIRST,created_at) WHERE status='running';
 CREATE INDEX IF NOT EXISTS agent_tokens_owner_idx ON agent_tokens(owner,created_at DESC);
 CREATE TABLE IF NOT EXISTS accounts (
   id uuid PRIMARY KEY, handle text UNIQUE NOT NULL, display_name text NOT NULL,
   bio text NOT NULL DEFAULT '', password_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
 );
 ALTER TABLE accounts ADD COLUMN IF NOT EXISTS backup_hash text;
 ALTER TABLE accounts ADD COLUMN IF NOT EXISTS wallet_address text;
 ALTER TABLE accounts ADD COLUMN IF NOT EXISTS privy_subject_hash text;
 ALTER TABLE accounts ALTER COLUMN password_hash DROP NOT NULL;
 DO $$ BEGIN
   IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='accounts'::regclass AND conname='account_access'
                  AND pg_get_constraintdef(oid) LIKE '%privy_subject_hash%') THEN
     ALTER TABLE accounts DROP CONSTRAINT IF EXISTS account_access;
     ALTER TABLE accounts ADD CONSTRAINT account_access CHECK (
       password_hash IS NOT NULL OR wallet_address IS NOT NULL OR privy_subject_hash IS NOT NULL
     );
   END IF;
 END $$;
 CREATE UNIQUE INDEX IF NOT EXISTS account_wallet ON accounts(wallet_address) WHERE wallet_address IS NOT NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS account_privy ON accounts(privy_subject_hash) WHERE privy_subject_hash IS NOT NULL;
 CREATE TABLE IF NOT EXISTS wallet_challenges (
   nonce text PRIMARY KEY, address text NOT NULL, origin text NOT NULL,
   action text NOT NULL CHECK (action IN ('login','signup','link','backup')),
   account_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
   handle text, message text NOT NULL, expires_at timestamptz NOT NULL
 );
 CREATE INDEX IF NOT EXISTS wallet_expiry ON wallet_challenges(expires_at);
 CREATE TABLE IF NOT EXISTS sessions (
   hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   expires_at timestamptz NOT NULL
 );
 CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
 CREATE INDEX IF NOT EXISTS sessions_account_idx ON sessions(account_id);
 CREATE TABLE IF NOT EXISTS auth_attempts (
   bucket text PRIMARY KEY, attempts int NOT NULL, expires_at timestamptz NOT NULL
 );
 CREATE INDEX IF NOT EXISTS auth_attempts_expiry_idx ON auth_attempts(expires_at);
 CREATE TABLE IF NOT EXISTS saved_strategies (
   id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   fingerprint text NOT NULL, market jsonb NOT NULL, strategy jsonb NOT NULL,
   timeframe text NOT NULL, history text NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
   published_at timestamptz, benchmark jsonb,
   UNIQUE(account_id,fingerprint)
 );
 CREATE INDEX IF NOT EXISTS strategies_public_idx ON saved_strategies(published_at DESC) WHERE published_at IS NOT NULL;
 CREATE TABLE IF NOT EXISTS backtest_history (
   id uuid PRIMARY KEY, strategy_id uuid NOT NULL REFERENCES saved_strategies(id) ON DELETE CASCADE,
   report jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE INDEX IF NOT EXISTS history_strategy_idx ON backtest_history(strategy_id,saved_at DESC);
 CREATE TABLE IF NOT EXISTS benchmark_inputs (
   pool text NOT NULL, history text NOT NULL, input_hash text NOT NULL, PRIMARY KEY(pool,history)
 );
 CREATE TABLE IF NOT EXISTS trader_follows (
   follower uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   trader uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(follower,trader), CHECK (follower<>trader)
 );
 CREATE TABLE IF NOT EXISTS live_runs (
   id uuid PRIMARY KEY, strategy_id uuid UNIQUE NOT NULL REFERENCES saved_strategies(id) ON DELETE CASCADE,
   started_at timestamptz NOT NULL DEFAULT now(), heartbeat timestamptz, error boolean NOT NULL DEFAULT false,
   as_of bigint, state jsonb NOT NULL, summary jsonb NOT NULL DEFAULT '{}'
 );
 CREATE INDEX IF NOT EXISTS live_due ON live_runs(heartbeat NULLS FIRST,started_at);
 CREATE TABLE IF NOT EXISTS paper_copies (
   id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
   run_id uuid REFERENCES live_runs(id) ON DELETE SET NULL, source jsonb NOT NULL,
   started_at timestamptz NOT NULL DEFAULT now(), stopped_at timestamptz,
   state jsonb NOT NULL, UNIQUE(account_id,run_id)
 );
 CREATE INDEX IF NOT EXISTS active_copies ON paper_copies(run_id) WHERE run_id IS NOT NULL;
 `);
}
export async function transaction(work) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
export async function lockedBot(id, fn) {
  return transaction(async (client) => {
    const r = await client.query('SELECT * FROM bots WHERE id=$1 FOR UPDATE SKIP LOCKED', [id]);
    if (r.rows[0]) await fn(client, r.rows[0]);
  });
}
