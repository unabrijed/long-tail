import { botFilter, botParams, resolveTarget, tokenTarget } from './target.js';
import { handleMcp } from '@tailsmith/mcp';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import { randomUUID, randomBytes } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { validate, backtest, candlesAt, historyWindow, periods } from '@tailsmith/core';
import { db } from './store.js';
import { candlesFor, poolsFor, validAddress } from './market.js';
import { initialState } from './paper.js';
import { identify, hash } from './auth.js';
const app = Fastify({ logger: { redact: ['req.headers.authorization'] }, bodyLimit: 262144 });
await app.register(cors, {
  methods: ['GET', 'HEAD', 'POST', 'DELETE'],
  origin: process.env.WEB_ORIGIN || 'http://localhost:3000',
});
const limits = new Map();
app.addHook('onRequest', async (req, reply) => {
  reply.header('X-Robots-Tag', 'noindex, nofollow');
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
// The API is served on its own origin. Its market feeds are not public web pages.
app.get('/robots.txt', async (_, reply) =>
  reply.type('text/plain; charset=utf-8').send('User-agent: *\nDisallow: /\n'),
);
app.setErrorHandler((err, req, reply) => {
  req.log.warn({ message: err.message }, 'Request failed');
  reply
    .code(err.statusCode || 400)
    .send({ error: err.statusCode === 500 ? 'Internal server error' : err.message });
});
async function requireScope(req, reply, scope) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  req.identity = await identify(token, process.env.API_TOKEN, db);
  if (!req.identity) {
    reply.code(401).send({ error: 'Valid API token required' });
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
      walletSwaps: false,
    },
  };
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

app.post('/mcp', async (req, reply) => {
  if (req.headers.origin && req.headers.origin !== (process.env.WEB_ORIGIN || 'http://localhost:3000')) {
    return reply.code(403).send({ error: 'Unexpected origin' });
  }
  if (!(await requireScope(req, reply, 'read'))) return;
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
  const res = await handleMcp(req.body, req.headers, request, req.identity.scopes);
  reply.header('Cache-Control', 'no-store');
  if (res.type) reply.type(res.type);
  return reply.code(res.status).send(res.body);
});
app.get('/mcp', async (_, reply) => reply.code(405).header('Allow', 'POST').send());

app.post('/v1/backtests', async (req, reply) => {
  if (!(await requireScope(req, reply, 'read'))) return;
  const { strategy, pool } = resolveTarget(req.body, req.identity.target);
  const timeframe = req.body?.timeframe ?? req.identity.target?.timeframe ?? '5m';
  if (typeof timeframe !== 'string' || !Object.hasOwn(periods, timeframe)) throw Error('Invalid timeframe');
  const history =
    req.body?.history === undefined ? (req.identity.target?.history ?? 'recent') : req.body.history;
  const data = await candlesFor(pool, history);
  const candles = candlesAt(data.candles, timeframe);
  if (candles.length < 16)
    throw Error(
      'Not enough complete ' +
        timeframe +
        ' candles. Choose a shorter interval or a market with more history.',
    );
  const result = backtest(strategy, candles, req.body?.assumptions);
  const context = {
    pool,
    strategyName: strategy.name,
    timeframe,
    history,
    partial: data.partial,
    candleCount: candles.length,
    from: candles[0][0],
    to: candles.at(-1)[0],
  };
  if (req.body?.detail === 'summary') {
    const { summary, assumptions, fills, mode } = result;
    return { context, mode, summary, assumptions, fillCount: fills.length, recentFills: fills.slice(-10) };
  }
  return { ...result, context };
});
app.get('/v1/bots', async (req, reply) => {
  if (!(await requireScope(req, reply, 'read'))) return;
  return (
    await db.query(
      'SELECT * FROM bots WHERE ' + botFilter + ' ORDER BY created_at DESC',
      botParams(req.identity),
    )
  ).rows;
});
app.post('/v1/bots', async (req, reply) => {
  if (!(await requireScope(req, reply, 'strategy:write'))) return;
  const { strategy, pool } = resolveTarget(req.body, req.identity.target);
  const id = randomUUID();
  const client = await db.connect();
  try {
    await client.query('BEGIN');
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
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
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
      'SELECT id,name,scopes,target,created_at,revoked_at FROM agent_tokens WHERE owner=$1 ORDER BY created_at DESC',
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
  await db.query('INSERT INTO agent_tokens(id,owner,name,hash,scopes,target) VALUES($1,$2,$3,$4,$5,$6)', [
    id,
    req.identity.owner,
    name,
    hash(token),
    JSON.stringify(scopes),
    target,
  ]);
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
await app.listen({ port: Number(process.env.PORT || 4000), host: process.env.API_HOST || '0.0.0.0' });
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, async () => {
    await app.close();
    await db?.end();
    process.exit(0);
  });
