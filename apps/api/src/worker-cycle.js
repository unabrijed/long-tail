import { db, lockedBot } from './store.js';
import { candlesFor } from './market.js';
import { paperTick } from './paper.js';
import { dueLive, processLive } from './live-worker.js';

async function processBot({ id, pool }, fetchBars, now) {
  // Network requests must not hold a row lock while a trader is pausing a bot.
  let data, error;
  try {
    data = await fetchBars(pool);
  } catch (e) {
    error = e;
  }
  await lockedBot(id, async (client, bot) => {
    if (bot.status !== 'running' || bot.pool !== pool) return;
    let result;
    try {
      if (error) throw error;
      result = paperTick(bot.strategy, bot.state, data.candles, now());
    } catch (e) {
      await client.query('UPDATE bots SET heartbeat=now(),error=$2 WHERE id=$1', [
        id,
        String(e.message).slice(0, 500),
      ]);
      return;
    }
    if (result) {
      const inserted = await client.query(
        'INSERT INTO decisions(bot_id,event_key,payload) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',
        [id, String(result.decision.time), result.decision],
      );
      if (inserted.rowCount)
        await client.query('UPDATE bots SET state=$2,updated_at=now() WHERE id=$1', [id, result.state]);
    }
    await client.query('UPDATE bots SET heartbeat=now(),error=NULL WHERE id=$1', [id]);
  });
}

export async function workerCycle({
  stopping = () => false,
  fetchBars = candlesFor,
  now = () => Date.now() / 1000,
} = {}) {
  await db.query(
    "INSERT INTO worker_health VALUES('paper',now()) ON CONFLICT(id) DO UPDATE SET heartbeat=now()",
  );
  // Every attempt moves to the back, including unavailable markets and already processed candles.
  const { rows } = await db.query(
    "SELECT id,pool FROM bots WHERE status='running' ORDER BY heartbeat NULLS FIRST,created_at,id LIMIT 50",
  );
  const live = await dueLive(now());
  const tasks = [];
  while (live.length || rows.length) {
    if (rows.length) tasks.push([processBot, rows.shift()]);
    if (live.length) tasks.push([processLive, live.shift()]);
  }
  async function next() {
    while (tasks.length && !stopping()) {
      const [processOne, bot] = tasks.shift();
      try {
        await processOne(bot, fetchBars, now);
      } catch (e) {
        console.error('Bot cycle failed', bot.id, e.message);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, tasks.length) }, next));
}
