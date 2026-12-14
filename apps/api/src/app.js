import { botFilter, botParams, resolveTarget, tokenTarget } from './target.js';
import { createServer, createDemoServer, handleMcp } from '@tailsmith/mcp';
import { demoContext, runBacktest, runDemo } from './backtest.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import { randomUUID, randomBytes } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { validate, historyWindow } from '@tailsmith/core';
import { db, transaction } from './store.js';
import {
  origins,
  publicPrivyId,
  registerAccounts,
  sessionIdentity,
  requireAccount,
  fail,
} from './accounts.js';
import { registerLibrary } from './library.js';
import { registerRecovery, lockAccount } from './recovery.js';
import { registerWallet } from './wallet.js';
import { registerPrivy } from './privy.js';
import { candlesFor, poolsFor, swapPair, validAddress } from './market.js';
import { initialState } from './paper.js';
import { identify, hash } from './auth.js';
export const app = Fastify({
  logger: { redact: ['req.headers.authorization', 'req.headers.cookie'] },
  bodyLimit: 262144,
});
await app.register(cors, {
  methods: ['GET', 'HEAD', 'POST', 'DELETE'],
  origin: origins,
  credentials: true,
});
const limits = new Map();
app.addHook('onRequest', async (req, reply) => {
  reply.header('X-Robots-Tag', 'noindex, nofollow');
  reply.header('Cache-Control', 'no-store');
  const now = Date.now(),
    old = limits.get(req.ip);
  const entry = old && now - old.at < 60000 ? old : { at: now, n: 0 };
  entry.n++;
  limits.set(req.ip, entry);
  if (limits.size > 10000) {
    for (const [k, v] of limits) if (now - v.at > 60000) limits.delete(k);
  }
  if (entry.n > 120) return reply.code(429).send({ error: 'Rate limit exceeded' });
});
// Also serve a root robots file when running the API on a separate origin.
app.get('/robots.txt', async (_, reply) =>
  reply.type('text/plain; charset=utf-8').send('User-agent: *\nDisallow: /\n'),
);
app.setErrorHandler((err, req, reply) => {
  if (err.code && !err.statusCode) {
    req.log.warn({ code: err.code }, 'Workspace dependency failed');
    return reply.code(503).send({ error: 'Workspace temporarily unavailable. Please retry.' });
  }
  req.log.warn({ message: err.message }, 'Request failed');
  reply
    .code(err.statusCode || 400)
    .send({ error: err.statusCode === 500 ? 'Internal server error' : err.message });
});
async function requireScope(req, reply, scope, { bearerOnly = false } = {}) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  req.identity =
    token !== undefined || bearerOnly
      ? await identify(token, process.env.API_TOKEN, db)
      : await sessionIdentity(req);
  if (!req.identity) {
    reply.code(401).send({ error: 'Sign in or provide a valid API token.' });
    return false;
  }
  if (!req.identity.scopes.includes(scope)) {
    reply.code(403).send({ error: 'Missing scope: ' + scope });
    return false;
  }
  if (!db) {
    reply.code(503).send({ error: 'DATABASE_URL is not configured' });
    return false;
  }
  return true;
}
registerAccounts(app);
registerPrivy(app);
registerRecovery(app);
registerWallet(app);
registerLibrary(app);
const uuid = (s) =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
app.get('/health', async () => {
  let database = 'unconfigured',
    worker = null;
  if (db) {
    try {
      await db.query('SELECT 1');
      database = 'connected';
      worker =
        (await db.query("SELECT heartbeat FROM worker_health WHERE id='paper'")).rows[0]?.heartbeat || null;
    } catch {
      database = 'unavailable';
    }
  }
  return {
    status: database === 'connected' ? 'ok' : 'degraded',
    database,
    worker,
    capabilities: {
      historicalCandles: !!process.env.COINGECKO_API_KEY,
      paperBots: database === 'connected' && !!worker && Date.now() - new Date(worker).getTime() < 120000,
      walletSwaps: database === 'connected' && !!publicPrivyId() && !!process.env.COINGECKO_API_KEY,
    },
  };
});
// Read-only market lookup. Signing and submitting a swap require the user's
// browser and wallet. Agent credentials cannot access account wallet data.
app.get('/v1/swap/market', { preHandler: requireAccount }, async (req) => {
  if (!publicPrivyId()) fail(503, 'Wallet swaps are unavailable on this deployment.');
  return swapPair(req.query.pool);
});
app.get('/v1/pools', async (req, reply) => {
  try {
    return await poolsFor(req.query.q);
  } catch (error) {
    return reply.code(error.statusCode || 503).send({ error: error.message });
  }
});
app.get('/v1/candles', async (req, reply) => {
  if (!validAddress(req.query.pool))
    return reply.code(400).send({ error: 'Valid Solana pool address required' });
  const { pool, history } = req.query;
  historyWindow(history);
  if (req.headers.accept === 'application/x-ndjson') {
    const stream = new PassThrough();
    const request = new AbortController();
    stream.once('close', () => request.abort());
    const write = (value) => stream.write(JSON.stringify(value) + '\n');
    candlesFor(pool, history, { signal: request.signal, onProgress: write })
      .then(write, (error) => {
        if (!request.signal.aborted) write({ error: error.message });
      })
      .finally(() => stream.end());
    return reply.type('application/x-ndjson').header('Cache-Control', 'no-store').send(stream);
  }
  try {
    return await candlesFor(pool, history);
  } catch (e) {
    return reply.code(503).send({ error: e.message });
  }
});
app.post('/v1/strategies/validate', async (req) => ({ valid: !!validate(req.body) }));
app.get('/v1/agent/context', async (req, reply) => {
  if (!(await requireScope(req, reply, 'read'))) return;
  const { scopes, target } = req.identity;
  return { scopes, target: target || null };
});

async function checkOrigin(req, reply) {
  if (req.headers.origin && !origins.includes(req.headers.origin)) {
    return reply.code(403).send({ error: 'Unexpected origin' });
  }
}

async function sendMcp(req, reply, server) {
  const res = await handleMcp(req.body, req.headers, server);
  reply.header('Cache-Control', 'no-store');
  if (res.type) reply.type(res.type);
  return reply.code(res.status).send(res.body);
}

for (const path of ['/mcp', '/mcp/demo']) {
  app.get(path, async (_, reply) => reply.code(405).header('Allow', 'POST').send());
}

// The demo has its own tool registry and never receives a workspace identity or route dispatcher.
app.post('/mcp/demo', { preHandler: checkOrigin }, async (req, reply) =>
  sendMcp(req, reply, createDemoServer(demoContext, runDemo)),
);

app.post('/mcp', { preHandler: checkOrigin }, async (req, reply) => {
  if (!(await requireScope(req, reply, 'read', { bearerOnly: true }))) return;
  if (req.identity.scopes.includes('tokens:manage'))
    return reply.code(403).send({ error: 'Use an issued agent token' });
  const request = async (url, method = 'GET', payload) => {
    const res = await app.inject({
      url,
      method,
      payload,
      remoteAddress: req.ip,
      headers: { authorization: req.headers.authorization },
    });
    return { ok: res.statusCode < 400, data: res.json() };
  };
  return sendMcp(req, reply, createServer(request, req.identity.scopes));
});

app.post('/v1/backtests', async (req, reply) => {
  if (!(await requireScope(req, reply, 'read'))) return;
  return runBacktest(req.body, req.identity.target);
});
app.get('/v1/bots', async (req, reply) => {
  if (!(await requireScope(req, reply, 'read'))) return;
  return (
    await db.query(
      'SELECT id,name,pool,strategy,status,state,created_at,updated_at,heartbeat,error FROM bots WHERE ' +
        botFilter +
        ' ORDER BY created_at DESC',
      botParams(req.identity),
    )
  ).rows;
});
app.post('/v1/bots', async (req, reply) => {
  if (!(await requireScope(req, reply, 'strategy:write'))) return;
  const { strategy, pool } = resolveTarget(req.body, req.identity.target);
  const id = randomUUID();
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [req.identity.owner]);
    const count = await client.query('SELECT count(*) FROM bots WHERE owner=$1', [req.identity.owner]);
    if (Number(count.rows[0].count) >= 20) throw Error('Workspace limit: 20 bots');
    await client.query('INSERT INTO bots(id,owner,name,pool,strategy,state) VALUES($1,$2,$3,$4,$5,$6)', [
      id,
      req.identity.owner,
      strategy.name,
      pool,
      strategy,
      initialState(),
    ]);
  });
  return reply.code(201).send({ id, status: 'stopped' });
});
app.post('/v1/bots/:id/:action', async (req, reply) => {
  if (!(await requireScope(req, reply, 'bots:control'))) return;
  const { id, action } = req.params;
  if (!uuid(id) || !['start', 'pause', 'resume', 'stop'].includes(action)) throw Error('Invalid bot command');
  const status = { start: 'running', resume: 'running', pause: 'paused', stop: 'stopped' }[action];
  const result = await db.query(
    "UPDATE bots SET status=$5,state=CASE WHEN status=$5 THEN state ELSE jsonb_set(state,'{pending}','null'::jsonb) END,updated_at=now() WHERE id=$4 AND " +
      botFilter +
      ' RETURNING id,status',
    [...botParams(req.identity), id, status],
  );
  if (!result.rowCount) return reply.code(404).send({ error: 'Bot not found' });
  return result.rows[0];
});
app.delete('/v1/bots/:id', { preHandler: requireAccount }, async (req) => {
  const { id } = req.params;
  if (!uuid(id)) fail(400, 'Invalid bot ID');
  await transaction(async (client) => {
    const {
      rows: [bot],
    } = await client.query('SELECT status FROM bots WHERE id=$1 AND owner=$2 FOR UPDATE', [
      id,
      req.identity.owner,
    ]);
    if (!bot) fail(404, 'Bot not found');
    if (bot.status !== 'stopped') fail(409, 'Stop the bot before deleting it.');
    await client.query('DELETE FROM decisions WHERE bot_id=$1', [id]);
    await client.query('DELETE FROM bots WHERE id=$1 AND owner=$2', [id, req.identity.owner]);
  });
  return { deleted: true };
});
app.get('/v1/bots/:id/decisions', async (req, reply) => {
  if (!(await requireScope(req, reply, 'read'))) return;
  if (!uuid(req.params.id)) throw Error('Invalid bot ID');
  return (
    await db.query(
      'SELECT d.id,d.payload,d.created_at FROM decisions d JOIN bots b ON b.id=d.bot_id WHERE b.id=$4 AND ' +
        botFilter +
        ' ORDER BY d.id DESC LIMIT 100',
      [...botParams(req.identity), req.params.id],
    )
  ).rows;
});
app.get('/v1/tokens', async (req, reply) => {
  if (!(await requireScope(req, reply, 'tokens:manage'))) return;
  return (
    await db.query(
      'SELECT id,name,scopes,target,created_at,revoked_at FROM agent_tokens WHERE owner=$1 ORDER BY revoked_at DESC NULLS FIRST,created_at DESC LIMIT 100',
      [req.identity.owner],
    )
  ).rows;
});
app.post('/v1/tokens', async (req, reply) => {
  if (!(await requireScope(req, reply, 'tokens:manage'))) return;
  const { name, scopes } = req.body;
  const target = tokenTarget(req.body.target);
  if (
    typeof name !== 'string' ||
    name.length < 1 ||
    name.length > 64 ||
    !Array.isArray(scopes) ||
    !scopes.length ||
    !scopes.every((s) => ['read', 'strategy:write', 'bots:control'].includes(s))
  )
    throw Error('Provide name and valid scopes');
  const id = randomUUID(),
    token = 'ts_' + randomBytes(32).toString('hex');
  await transaction(async (client) => {
    const owner = req.identity.owner;
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [owner]);
    // Serialize session-issued credentials with account recovery and revocation.
    if (req.identity.account) await lockAccount(client, req);
    const { rows } = await client.query(
      'SELECT count(*) FROM agent_tokens WHERE owner=$1 AND revoked_at IS NULL',
      [owner],
    );
    if (Number(rows[0].count) >= 20)
      throw Error('Revoke a credential first. Each workspace allows 20 active tokens.');
    await client.query(
      'INSERT INTO agent_tokens(id,owner,name,hash,scopes,target) VALUES($1,$2,$3,$4,$5,$6)',
      [id, owner, name, hash(token), JSON.stringify(scopes), target],
    );
  });
  reply.header('Cache-Control', 'no-store');
  return { id, token, scopes, target };
});
app.delete('/v1/tokens/:id', async (req, reply) => {
  if (!(await requireScope(req, reply, 'tokens:manage'))) return;
  if (!uuid(req.params.id)) throw Error('Invalid token ID');
  await db.query('UPDATE agent_tokens SET revoked_at=now() WHERE id=$1 AND owner=$2', [
    req.params.id,
    req.identity.owner,
  ]);
  return { revoked: true };
});
