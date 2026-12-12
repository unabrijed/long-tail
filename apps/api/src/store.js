import pg from 'pg';import {checkServerIdentity} from 'node:tls';import {readFileSync} from 'node:fs';
export const db=process.env.DATABASE_URL?new pg.Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:10000,...((process.env.DATABASE_SSL_CA||process.env.DATABASE_SSL_CA_FILE)?{ssl:{ca:process.env.DATABASE_SSL_CA||readFileSync(process.env.DATABASE_SSL_CA_FILE,'utf8'),servername:process.env.DATABASE_SSL_SERVERNAME,rejectUnauthorized:true,checkServerIdentity:(host,cert)=>checkServerIdentity(process.env.DATABASE_SSL_SERVERNAME||host,cert)}}:{})}):null;
export async function migrate(){if(!db)throw new Error('DATABASE_URL is required');await db.query(`
 CREATE TABLE IF NOT EXISTS bots(id uuid PRIMARY KEY, owner text NOT NULL, name text NOT NULL, pool text NOT NULL, strategy jsonb NOT NULL, status text NOT NULL DEFAULT 'stopped', state jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), heartbeat timestamptz, error text);
 CREATE TABLE IF NOT EXISTS decisions(id bigserial PRIMARY KEY,bot_id uuid NOT NULL REFERENCES bots(id),event_key text NOT NULL,payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(bot_id,event_key));
 CREATE TABLE IF NOT EXISTS agent_tokens(id uuid PRIMARY KEY,owner text NOT NULL,name text NOT NULL,hash text UNIQUE NOT NULL,scopes jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),revoked_at timestamptz);
 ALTER TABLE agent_tokens ADD COLUMN IF NOT EXISTS target jsonb;
 CREATE TABLE IF NOT EXISTS worker_health(id text PRIMARY KEY,heartbeat timestamptz NOT NULL);
 CREATE INDEX IF NOT EXISTS bots_owner_idx ON bots(owner);
 CREATE INDEX IF NOT EXISTS decisions_bot_idx ON decisions(bot_id,id DESC);
 `)}
export async function lockedBot(id,fn){const client=await db.connect();try{await client.query('BEGIN');const r=await client.query('SELECT * FROM bots WHERE id=$1 FOR UPDATE SKIP LOCKED',[id]);if(r.rows[0])await fn(client,r.rows[0]);await client.query('COMMIT')}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}
