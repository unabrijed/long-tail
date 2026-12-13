import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { defaultMarket, template } from '@tailsmith/core';
import { initialState } from './paper.js';
import { isolatedDatabase } from '../test/database.js';

test(
  'worker rotates bots across owners and respects a pause during a data request',
  { skip: !process.env.TEST_DATABASE_URL, timeout: 30000 },
  async (t) => {
    const isolated = await isolatedDatabase(process.env.TEST_DATABASE_URL);
    process.env.DATABASE_URL = isolated.url;
    const { db, migrate } = await import('./store.js');
    const { workerCycle } = await import('./worker-cycle.js');
    t.after(async () => {
      await db.end();
      await isolated.close();
    });
    await migrate();
    await t.test('the worker reconnects after losing an idle database connection', async (t) => {
      const warning = t.mock.method(console, 'warn', () => {});
      const client = await db.connect();
      const pid = client.processID;
      client.release();
      client.emit('error', Object.assign(Error('private connection details'), { code: 'ECONNRESET' }));
      assert.deepEqual(warning.mock.calls[0].arguments, ['Idle PostgreSQL connection lost', 'ECONNRESET']);
      await workerCycle();
      const { rows } = await db.query("SELECT pg_backend_pid() AS pid FROM worker_health WHERE id='paper'");
      assert.equal(rows.length, 1);
      assert.notEqual(rows[0].pid, pid);
    });
    const pool = defaultMarket.address;
    const bad = 'A'.repeat(44);
    const bots = Array.from({ length: 55 }, (_, i) => ({
      id: randomUUID(),
      owner: 'owner-' + Math.floor(i / 15),
      pool: i === 0 ? bad : pool,
    }));
    await db.query(
      `INSERT INTO bots(id,owner,pool,name,strategy,state,status)
       SELECT id,owner,pool,'Test',$2,$3,'running'
       FROM jsonb_to_recordset($1::jsonb) AS t(id uuid,owner text,pool text)`,
      [JSON.stringify(bots), template, initialState()],
    );
    const candles = Array.from({ length: 20 }, (_, i) => [300 * i, 1, 1, 1, 1, 10]);
    const options = {
      now: () => 6000,
      fetchBars: async (address) => {
        if (address === bad) throw Error('Provider unavailable');
        return { candles };
      },
    };
    await workerCycle(options);
    assert.equal((await db.query('SELECT * FROM bots WHERE heartbeat IS NULL')).rowCount, 5);
    await workerCycle(options);
    assert.equal((await db.query('SELECT * FROM bots WHERE heartbeat IS NULL')).rowCount, 0);
    assert.equal((await db.query('SELECT * FROM bots WHERE error IS NOT NULL')).rowCount, 1);
    assert.equal((await db.query('SELECT * FROM decisions')).rowCount, 54);
    const paused = bots.at(-1).id;
    await db.query("UPDATE bots SET status='stopped' WHERE id<>$1", [paused]);
    await workerCycle({
      now: () => 6300,
      fetchBars: async () => {
        await db.query("UPDATE bots SET status='paused' WHERE id=$1", [paused]);
        return { candles: [...candles, [6000, 1, 1, 1, 1, 10]] };
      },
    });
    const {
      rows: [bot],
    } = await db.query('SELECT status,state FROM bots WHERE id=$1', [paused]);
    assert.equal(bot.status, 'paused');
    assert.equal(bot.state.lastCandle, 5700);
    assert.equal((await db.query('SELECT * FROM decisions WHERE bot_id=$1', [paused])).rowCount, 1);
  },
);
