import { candlesAt, periods } from '@tailsmith/core';
import { db, transaction } from './store.js';
import { paperTick } from './paper.js';

// Mark every active copy on the same completed bar. Only a fill from the
// public run can change quantities. No strategy evaluation or network order
// takes place on a follower's behalf.
function mirror(copy, leader, time) {
  const state = copy.state;
  const { fill } = leader.decision;
  const source = leader.state;
  let executed;
  if (fill?.side === 'buy') {
    const spend = Math.min((fill.price * fill.quantity * state.capital) / source.capital, state.cash / 1.003);
    if (spend > 0) {
      const fee = spend * 0.003;
      const quantity = spend / fill.price;
      state.quantity += quantity;
      state.cost += spend + fee;
      state.cash = Math.max(0, state.cash - spend - fee);
      executed = { ...fill, quantity, fee };
    }
  } else if (fill?.side === 'sell' && state.quantity > 0) {
    const gross = state.quantity * fill.price;
    const fee = gross * 0.003;
    const pnl = gross - fee - state.cost;
    executed = { ...fill, quantity: state.quantity, fee, pnl };
    state.cash += gross - fee;
    state.realizedPnl += pnl;
    state.quantity = state.cost = 0;
    state.lastClose = time;
    state.closedTrades++;
  }
  state.lastCandle = source.lastCandle;
  state.markPrice = source.markPrice;
  if (executed) {
    state.fills = [{ ...executed, time }, ...(state.fills || [])].slice(0, 50);
    state.fillCount = (state.fillCount || 0) + 1;
  }
  return { id: copy.id, state };
}

function score({ state, decision }, previous, asOf) {
  const equity = state.cash + state.quantity * state.markPrice;
  const netPnl = equity - state.capital;
  const peak = Math.max(previous.peak || state.capital, equity);
  const fills = previous.fills || [];
  return {
    peak,
    netPnl,
    returnPct: (100 * netPnl) / state.capital,
    maxDrawdown: Math.max(previous.maxDrawdown || 0, (100 * (peak - equity)) / peak),
    fillCount: (previous.fillCount || 0) + (decision.fill ? 1 : 0),
    fills: decision.fill ? [{ time: asOf, ...decision.fill }, ...fills].slice(0, 20) : fills,
    closedTrades: state.closedTrades,
    curve: [...(previous.curve || [0]), netPnl].slice(-60),
  };
}

export async function processLive({ id, pool }, fetchBars, now) {
  let data;
  try {
    data = await fetchBars(pool);
  } catch {
    await db.query('UPDATE live_runs SET heartbeat=now(),error=true WHERE id=$1', [id]);
    return;
  }
  await transaction(async (client) => {
    // Lock in the same order as subscription changes. A stopped run can
    // never be resurrected by a late response from the market provider.
    const {
      rows: [run],
    } = await client.query(
      "SELECT r.*,s.strategy,s.timeframe FROM live_runs r JOIN saved_strategies s ON s.id=r.strategy_id WHERE r.id=$1 AND s.published_at IS NOT NULL AND s.market->>'address'=$2 FOR UPDATE OF r SKIP LOCKED",
      [id, pool],
    );
    if (!run) return;
    const period = periods[run.timeframe];
    const ts = now();
    const bars = candlesAt(data.candles, run.timeframe);
    const asOf = bars.at(-1)?.[0] + period;
    let result;
    try {
      // Pre-activation prices may warm up the indicators but may never generate a signal or fill.
      if (asOf <= +run.started_at / 1000 || asOf <= Number(run.as_of)) {
        await client.query('UPDATE live_runs SET heartbeat=now() WHERE id=$1', [id]);
        return;
      }
      result = paperTick(run.strategy, run.state, bars, ts, run.timeframe);
    } catch {
      await client.query('UPDATE live_runs SET heartbeat=now(),error=true WHERE id=$1', [id]);
      return;
    }
    if (!result) return;
    const summary = score(result, run.summary, asOf);
    const { rows } = await client.query(
      'SELECT id,state FROM paper_copies WHERE run_id=$1 AND started_at < to_timestamp($2) ORDER BY id FOR UPDATE',
      [id, asOf],
    );
    if (rows.length) {
      const updates = rows.map((copy) => mirror(copy, result, asOf));
      await client.query(
        'UPDATE paper_copies c SET state=u.state FROM jsonb_to_recordset($1::jsonb) AS u(id uuid,state jsonb) WHERE c.id=u.id AND c.run_id=$2',
        [JSON.stringify(updates), id],
      );
    }
    await client.query(
      'UPDATE live_runs SET state=$2,summary=$3,as_of=$4,heartbeat=now(),error=false WHERE id=$1',
      [id, result.state, summary, asOf],
    );
  });
}

export async function dueLive(at) {
  // No provider call is needed until the next complete interval.
  const { rows } = await db.query(
    "SELECT r.id,s.market->>'address' AS pool FROM live_runs r JOIN saved_strategies s ON s.id=r.strategy_id " +
      "CROSS JOIN LATERAL (SELECT CASE s.timeframe WHEN '1h' THEN 3600 WHEN '15m' THEN 900 ELSE 300 END AS period) p " +
      'WHERE s.published_at IS NOT NULL AND COALESCE(r.as_of,extract(epoch FROM r.started_at)) < floor($1::float/p.period)*p.period ' +
      'ORDER BY r.heartbeat NULLS FIRST, r.started_at,r.id LIMIT 50',
    [at],
  );
  return rows;
}
