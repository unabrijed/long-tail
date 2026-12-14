import { randomUUID } from 'node:crypto';
import { db, transaction } from './store.js';
import { initialState } from './paper.js';
import { fail, requireAccount, validHandle } from './accounts.js';

const route = { preHandler: requireAccount };
const workerReady =
  "EXISTS(SELECT 1 FROM worker_health WHERE id='paper' AND heartbeat>now()-interval '120 seconds')";
export const fresh =
  '(' +
  workerReady +
  ' AND r.error=false AND r.as_of IS NOT NULL AND r.as_of<=extract(epoch FROM now()) ' +
  "AND r.as_of>=extract(epoch FROM now())-(CASE s.timeframe WHEN '1h' THEN 3600 WHEN '15m' THEN 900 ELSE 300 END)-120)";
export const liveFields =
  "CASE WHEN r.id IS NOT NULL THEN r.summary || jsonb_build_object('runId',r.id,'startedAt',r.started_at,'asOf',r.as_of,'fresh'," +
  fresh +
  ",'waiting',r.as_of IS NULL AND r.error=false AND " +
  workerReady +
  ') END AS live';

export function resourceId(req) {
  const { id } = req.params;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) fail(404, 'Record not found.');
  return id;
}

async function accountLimit(client, owner, query, max, message) {
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [owner]);
  const {
    rows: [{ count }],
  } = await client.query(query, [owner]);
  if (Number(count) >= max) fail(409, message);
}

async function enableLive(req) {
  const owner = req.identity.owner;
  const strategy = resourceId(req);
  return transaction(async (client) => {
    await accountLimit(
      client,
      owner,
      'SELECT count(*) FROM live_runs r JOIN saved_strategies s ON s.id=r.strategy_id WHERE s.account_id=$1',
      5,
      'Stop a live run first. Each trader can track five strategies at once.',
    );
    const { rowCount } = await client.query(
      'SELECT id FROM saved_strategies WHERE id=$1 AND account_id=$2 AND published_at IS NOT NULL FOR UPDATE',
      [strategy, owner],
    );
    if (!rowCount) fail(404, 'Publish your strategy before starting live tracking.');
    const {
      rows: [run],
    } = await client.query(
      'INSERT INTO live_runs(id,strategy_id,state) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,started_at',
      [randomUUID(), strategy, initialState()],
    );
    if (!run) fail(409, 'This strategy is already being tracked.');
    return run;
  });
}

// Lock the strategy before its run, then the active copies. Unpublishing,
// deleting and stopping all use this path and freeze copies at their last mark.
export async function retireStrategy(req, change) {
  const owner = req.identity.owner;
  const id = resourceId(req);
  return transaction(async (client) => {
    const { rowCount } = await client.query(
      'SELECT id FROM saved_strategies WHERE id=$1 AND account_id=$2 FOR UPDATE',
      [id, owner],
    );
    if (!rowCount) fail(404, 'Strategy not found.');
    const {
      rows: [run],
    } = await client.query('SELECT id FROM live_runs WHERE strategy_id=$1 FOR UPDATE', [id]);
    if (change === 'stop' && (!run || run.id !== req.body?.runId))
      fail(409, 'Tracking has changed. Refresh your library.');
    if (run) {
      await client.query('UPDATE paper_copies SET stopped_at=now(),run_id=NULL WHERE run_id=$1', [run.id]);
      await client.query('DELETE FROM live_runs WHERE id=$1', [run.id]);
    }
    if (change === 'remove') {
      await client.query('DELETE FROM saved_strategies WHERE id=$1', [id]);
      return { deleted: true };
    }
    if (change === 'unpublish') {
      await client.query('UPDATE saved_strategies SET published_at=NULL,benchmark=NULL WHERE id=$1', [id]);
      return { published: false };
    }
    return { stopped: true };
  });
}

async function startCopy(req) {
  const strategy = resourceId(req);
  const owner = req.identity.owner;
  const { budgetUsd, runId } = req.body || {};
  if (!Number.isSafeInteger(budgetUsd) || budgetUsd < 1 || budgetUsd > 10000)
    fail(400, 'Choose a whole-dollar paper allocation between $1 and $10,000.');
  return transaction(async (client) => {
    await accountLimit(
      client,
      owner,
      'SELECT count(*) FROM paper_copies WHERE account_id=$1',
      20,
      'Remove a stopped copy first. Each account has room for 20 copies.',
    );
    const {
      rows: [source],
    } = await client.query(
      "SELECT r.id, s.account_id, s.market,s.strategy->>'name' AS name,s.timeframe,a.handle FROM live_runs r " +
        'JOIN saved_strategies s ON s.id=r.strategy_id JOIN accounts a ON a.id=s.account_id ' +
        'WHERE s.id=$1 AND s.published_at IS NOT NULL FOR UPDATE OF r',
      [strategy],
    );
    if (!source || source.id !== runId) fail(409, 'Tracking has changed. Refresh before copying.');
    if (source.account_id === owner) fail(400, 'You already own this strategy.');
    const { name, handle, market, timeframe } = source;
    const {
      rows: [copy],
    } = await client.query(
      'INSERT INTO paper_copies(id,account_id,run_id,source,state) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id,started_at',
      [
        randomUUID(),
        owner,
        runId,
        { name, handle, market, timeframe, strategyId: strategy },
        initialState(budgetUsd),
      ],
    );
    if (!copy) fail(409, 'You are already copying this run.');
    return copy;
  });
}

async function copies(req) {
  const { rows } = await db.query(
    'SELECT c.id,c.source,c.state,c.started_at,c.stopped_at,c.run_id AS "runId", ' +
      "CASE WHEN c.run_id IS NULL THEN 'stopped' ELSE 'running' END AS status, " +
      fresh +
      ' AS fresh,r.as_of AS "asOf" FROM paper_copies c LEFT JOIN live_runs r ON r.id=c.run_id ' +
      'LEFT JOIN saved_strategies s ON s.id=r.strategy_id WHERE c.account_id=$1 ORDER BY c.started_at DESC',
    [req.identity.owner],
  );
  return rows;
}

async function following(req) {
  const { rows } = await db.query(
    'SELECT a.handle,CASE WHEN count(s.id)>0 THEN a.display_name END AS "displayName",count(s.id)::int AS strategies,max(s.published_at) AS latest ' +
      'FROM trader_follows f JOIN accounts a ON a.id=f.trader LEFT JOIN saved_strategies s ON s.account_id=f.trader AND s.published_at IS NOT NULL ' +
      'WHERE f.follower=$1 GROUP BY a.id ORDER BY latest DESC NULLS LAST,a.handle',
    [req.identity.owner],
  );
  return rows;
}

async function follow(req) {
  const handle = req.params.handle;
  if (!validHandle(handle)) fail(400, 'Invalid trader handle.');
  const owner = req.identity.owner;
  if (handle === req.identity.account.handle) fail(400, 'Choose another trader to follow.');
  if (req.method === 'DELETE') {
    await db.query(
      'DELETE FROM trader_follows WHERE follower=$1 AND trader=(SELECT id FROM accounts WHERE handle=$2)',
      [owner, handle],
    );
    return { following: false };
  }
  return transaction(async (client) => {
    await accountLimit(
      client,
      owner,
      'SELECT count(*) FROM trader_follows WHERE follower=$1',
      100,
      'You can follow up to 100 traders.',
    );
    const {
      rows: [trader],
    } = await client.query(
      'SELECT a.id FROM accounts a JOIN saved_strategies s ON s.account_id=a.id WHERE a.handle=$1 AND s.published_at IS NOT NULL LIMIT 1',
      [handle],
    );
    if (!trader) fail(404, 'Trader not found.');
    await client.query('INSERT INTO trader_follows(follower,trader) VALUES($1,$2) ON CONFLICT DO NOTHING', [
      owner,
      trader.id,
    ]);
    return { following: true };
  });
}

export function registerCommunity(app) {
  app.post('/v1/library/:id/live', route, enableLive);
  app.delete('/v1/library/:id/live', route, (req) => retireStrategy(req, 'stop'));
  app.get('/v1/following', route, following);
  app.post('/v1/following/:handle', route, follow);
  app.delete('/v1/following/:handle', route, follow);
  app.get('/v1/copies', route, copies);
  app.post('/v1/community/:id/copy', route, startCopy);
  app.post('/v1/copies/:id/stop', route, async (req) => {
    const { rowCount } = await db.query(
      'UPDATE paper_copies SET run_id=NULL,stopped_at=COALESCE(stopped_at,now()) WHERE id=$1 AND account_id=$2',
      [resourceId(req), req.identity.owner],
    );
    if (!rowCount) fail(404, 'Paper copy not found.');
    return { stopped: true };
  });
  app.delete('/v1/copies/:id', route, async (req) => {
    const { rowCount } = await db.query(
      'DELETE FROM paper_copies WHERE id=$1 AND account_id=$2 AND run_id IS NULL',
      [resourceId(req), req.identity.owner],
    );
    if (!rowCount) fail(404, 'Stop your paper copy before removing it.');
    return { deleted: true };
  });
}
