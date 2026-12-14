import { fresh, liveFields, registerCommunity, retireStrategy, resourceId } from './community.js';
import { randomUUID } from 'node:crypto';
import { defaultMarket, demoHistory, historyWindow, periods } from '@tailsmith/core';
import { fail, requireAccount, validHandle } from './accounts.js';
import { hash } from './auth.js';
import { runBacktest } from './backtest.js';
import { candlesFor, poolsFor, validAddress } from './market.js';
import { db, transaction } from './store.js';
import { resolveTarget } from './target.js';

const privateRoute = { preHandler: requireAccount };
const privateFields = 'id,market,strategy,timeframe,history,saved_at,published_at,benchmark';
const publicFields = `s.id,s.market,s.strategy,s.timeframe,s.published_at,s.benchmark,
  json_build_object('handle',a.handle,'displayName',a.display_name,'bio',a.bio) AS trader,${liveFields}`;
const published =
  'FROM saved_strategies s JOIN accounts a ON s.account_id=a.id LEFT JOIN live_runs r ON s.id=r.strategy_id WHERE s.published_at IS NOT NULL';
const missing = () => fail(404, 'Strategy not found.');
const pageSize = 18;

// Keep unknown JSON fields, including notes and client-supplied results, out of shared strategies.
// Fixed key order also makes a strategy's fingerprint independent of JSONB key order.
function snapshot(input) {
  const { name, version, orderUsd, maxExposureUsd, entry, exit } = input;
  function rule(row) {
    if (row.all) return { all: row.all.map(rule) };
    if (row.any) return { any: row.any.map(rule) };
    return { field: row.field, op: row.op, value: row.value };
  }
  return { name, version, orderUsd, maxExposureUsd, entry: rule(entry), exit: rule(exit) };
}

async function marketFor(pool) {
  if (pool === defaultMarket.address) return defaultMarket;
  const { pools } = await poolsFor(pool);
  const found = pools.find((p) => p.address === pool);
  if (!found) fail(400, 'CoinGecko could not confirm this pool. Choose a market in Discover.');
  return { address: pool, name: found.name, dex: found.dex };
}

async function save(owner, { market, strategy, timeframe, history }, { report, clone = false } = {}) {
  const clean = snapshot(strategy);
  const fingerprint = () => hash(JSON.stringify([market.address, clean, timeframe]));
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [owner]);
    const { rows } = await client.query('SELECT fingerprint FROM saved_strategies WHERE account_id=$1', [
      owner,
    ]);
    const existing = new Set(rows.map((row) => row.fingerprint));
    if (existing.size >= 100 && (clone || !existing.has(fingerprint())))
      fail(409, 'Your library has 100 strategies. Remove one to save another.');
    // Cloning must create a private entry even when the same rules are already public in this account.
    if (clone) {
      for (let n = 1; existing.has(fingerprint()); n++) {
        const suffix = n === 1 ? ' (copy)' : ' (copy ' + n + ')';
        clean.name = strategy.name.slice(0, 80 - suffix.length).replace(/[\ud800-\udbff]$/, '') + suffix;
      }
    }
    const {
      rows: [saved],
    } = await client.query(
      `INSERT INTO saved_strategies(id,account_id,fingerprint,market,strategy,timeframe,history)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(account_id,fingerprint)
       DO UPDATE SET saved_at=now(), history=EXCLUDED.history RETURNING ${privateFields}`,
      [randomUUID(), owner, fingerprint(), market, clean, timeframe, history],
    );
    if (report) {
      await client.query('INSERT INTO backtest_history(id,strategy_id,report) VALUES($1,$2,$3)', [
        randomUUID(),
        saved.id,
        report,
      ]);
      await client.query(
        `DELETE FROM backtest_history WHERE id IN (
          SELECT h.id FROM backtest_history h JOIN saved_strategies s ON s.id=h.strategy_id
          WHERE s.account_id=$1 ORDER BY h.saved_at DESC,h.id OFFSET 100)`,
        [owner],
      );
    }
    return saved;
  });
}

export async function saveFromStudio(owner, body) {
  const { strategy: input, pool } = resolveTarget(body);
  const { timeframe, history, inputSha256 } = body;
  if (typeof timeframe !== 'string' || !Object.hasOwn(periods, timeframe)) fail(400, 'Invalid timeframe.');
  if (typeof history !== 'string') fail(400, 'Select a history range.');
  historyWindow(history);
  const strategy = snapshot(input);
  let report;
  if (inputSha256 !== undefined) {
    if (typeof inputSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(inputSha256))
      fail(400, 'Invalid candle hash.');
    const result = await runBacktest({ pool, strategy, timeframe, history, detail: 'summary' });
    if (result.context.inputSha256 !== inputSha256)
      fail(409, 'Market data changed. Refresh the market and run the backtest again before saving.');
    const { context, summary, assumptions, fillCount, totalFeesUsd } = result;
    report = { context, summary, assumptions, fillCount, totalFeesUsd };
  }
  const market = await marketFor(pool);
  return save(owner, { market, strategy, timeframe, history }, { report });
}

// All traders use the same complete UTC week and execution assumptions for a pool.
// A newly launched pool can still be shared without entering the leaderboard.
async function benchmarkFor({ market, strategy, timeframe }) {
  const pool = market.address;
  const history = demoHistory;
  const data = await candlesFor(pool, history);
  if (data.partial) return null;
  const { context, summary, assumptions, fills, equity } = await runBacktest(
    { pool, strategy, timeframe, history },
    null,
    { requireComplete: true },
  );
  const { capital, feeBps, slippageBps } = assumptions;
  const curve = [0];
  for (let i = 1; i <= 40; i++) curve.push(equity[Math.ceil((i * equity.length) / 40) - 1].value - capital);
  return {
    history,
    inputSha256: context.inputSha256,
    candleCount: context.candleCount,
    netPnl: summary.netPnl,
    maxDrawdown: summary.maxDrawdown,
    closedTrades: summary.closedTrades,
    fillCount: fills.length,
    capital,
    feeBps,
    slippageBps,
    curve,
  };
}

export async function publishStrategy(owner, id) {
  const {
    rows: [saved],
  } = await db.query(`SELECT ${privateFields} FROM saved_strategies WHERE id=$1 AND account_id=$2`, [
    id,
    owner,
  ]);
  if (!saved) missing();
  if (saved.published_at) return saved;
  const benchmark = await benchmarkFor(saved);
  return transaction(async (client) => {
    if (benchmark) {
      const args = [saved.market.address, benchmark.history, benchmark.inputSha256];
      await client.query('INSERT INTO benchmark_inputs VALUES($1,$2,$3) ON CONFLICT DO NOTHING', args);
      const match = await client.query(
        'SELECT 1 FROM benchmark_inputs WHERE pool=$1 AND history=$2 AND input_hash=$3',
        args,
      );
      if (!match.rowCount)
        fail(409, 'CoinGecko revised this benchmark. Publication paused to keep scores comparable.');
    }
    const {
      rows: [row],
    } = await client.query(
      `UPDATE saved_strategies SET published_at=COALESCE(published_at,now()),benchmark=$3
       WHERE id=$1 AND account_id=$2 RETURNING ${privateFields}`,
      [id, owner, benchmark],
    );
    if (!row) missing();
    return row;
  });
}

async function community(req) {
  if (!db) fail(503, 'Community needs a configured workspace database.');
  const { trader, pool, page = '1', sort = 'recent' } = req.query;
  if (trader !== undefined && !validHandle(trader)) fail(400, 'Invalid trader handle.');
  if (pool !== undefined && !validAddress(pool)) fail(400, 'Invalid pool.');
  if (
    typeof page !== 'string' ||
    !/^[1-9]\d{0,3}$/.test(page) ||
    !['recent', 'ranked', 'live'].includes(sort)
  )
    fail(400, 'Invalid sort or page.');

  const live = sort === 'live';
  const ranked = sort === 'ranked' || live;
  const offset = (Number(page) - 1) * pageSize;
  const { rows: markets } = await db.query(
    `SELECT DISTINCT ON (s.market->>'address') s.market ${published}
     AND CASE $1::text WHEN 'live' THEN r.id IS NOT NULL
        WHEN 'ranked' THEN (s.benchmark->>'fillCount')::int>0 AND s.benchmark->>'history'=$2
        ELSE true END
     ORDER BY s.market->>'address', s.published_at DESC`,
    [sort, demoHistory],
  );
  const available = markets.map((row) => row.market).sort((a, b) => a.name.localeCompare(b.name));
  const selected =
    pool ||
    (ranked ? (available.find((m) => m.address === defaultMarket.address) || available[0])?.address : null);

  const metric = live ? 'live' : 'benchmark';
  const score = `(${metric}->>'netPnl')::float DESC, (${metric}->>'maxDrawdown')::float, published_at,id`;
  const eligible = live
    ? `${fresh} AND (r.summary->>'fillCount')::int>0`
    : "(s.benchmark->>'fillCount')::int>0 AND s.benchmark->>'history'=$2";
  const { rows } = ranked
    ? await db.query(
        `WITH candidates AS (SELECT ${publicFields},s.account_id ${published}
       AND s.market->>'address'=$1 AND ${eligible})
     SELECT * FROM (SELECT *,row_number() OVER(PARTITION BY account_id ORDER BY ${score}) AS best FROM candidates) ranked
     WHERE best=1 ORDER BY ${score} LIMIT $${live ? 2 : 3} OFFSET $${live ? 3 : 4}`,
        live ? [selected, pageSize + 1, offset] : [selected, demoHistory, pageSize + 1, offset],
      )
    : await db.query(
        `SELECT ${publicFields} ${published}
        AND ($1::text IS NULL OR a.handle=$1) AND ($2::text IS NULL OR s.market->>'address'=$2)
        ORDER BY s.published_at DESC,s.id LIMIT $3 OFFSET $4`,
        [trader, pool, pageSize + 1, offset],
      );
  const warming =
    live && !offset
      ? (
          await db.query(
            `SELECT ${publicFields} ${published} AND r.id IS NOT NULL AND s.market->>'address'=$1
       AND (${eligible}) IS NOT TRUE ORDER BY r.started_at DESC LIMIT 6`,
            [selected],
          )
        ).rows
      : [];
  return {
    strategies: rows
      .slice(0, pageSize)
      .map(({ best, account_id, ...row }, index) => (ranked ? { ...row, rank: offset + index + 1 } : row)),
    ...(live && { warming }),
    markets: available,
    pool: selected ?? null,
    more: rows.length > pageSize,
    history: live ? null : demoHistory,
  };
}

async function publicStrategy(req) {
  if (!db) fail(503, 'Community needs a configured workspace database.');
  const {
    rows: [row],
  } = await db.query(`SELECT ${publicFields} ${published} AND s.id=$1`, [resourceId(req)]);
  if (!row) missing();
  if (!row.live) delete row.live;
  return row;
}

export function registerLibrary(app) {
  registerCommunity(app);
  app.get('/v1/library', privateRoute, async (req) => {
    const args = [req.identity.owner];
    const strategies = await db.query(
      `SELECT s.id,s.market,s.strategy,s.timeframe,s.history,s.saved_at,s.published_at,s.benchmark,${liveFields} FROM saved_strategies s LEFT JOIN live_runs r ON r.strategy_id=s.id WHERE s.account_id=$1 ORDER BY s.saved_at DESC`,
      args,
    );
    const runs = await db.query(
      `SELECT h.* FROM backtest_history h JOIN saved_strategies s ON h.strategy_id=s.id
       WHERE s.account_id=$1 ORDER BY h.saved_at DESC,h.id LIMIT 100`,
      args,
    );
    return { strategies: strategies.rows, runs: runs.rows };
  });
  app.post('/v1/library', privateRoute, (req) => saveFromStudio(req.identity.owner, req.body));
  app.post('/v1/library/:id/publish', privateRoute, (req) =>
    publishStrategy(req.identity.owner, resourceId(req)),
  );
  app.delete('/v1/library/:id/publish', privateRoute, (req) => retireStrategy(req, 'unpublish'));
  app.delete('/v1/library/:id', privateRoute, (req) => retireStrategy(req, 'remove'));
  app.get('/v1/community', community);
  app.get('/v1/community/:id', publicStrategy);
  app.post('/v1/community/:id/clone', privateRoute, async (req) => {
    const shared = await publicStrategy(req);
    return save(
      req.identity.owner,
      { ...shared, history: shared.benchmark?.history || 'recent' },
      { clone: true },
    );
  });
}
