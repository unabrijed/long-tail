import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { defaultMarket, demoHistory, template, periods } from '@tailsmith/core';
import { workspace } from '../test/workspace.js';

test(
  'opt-in live tracking, follows and proportional paper copying',
  { skip: !process.env.TEST_DATABASE_URL, timeout: 30000 },
  async (t) => {
    const { db, request, post, signup } = await workspace(t);
    const { workerCycle } = await import('./worker-cycle.js');
    const { processLive } = await import('./live-worker.js');
    const owner = await signup('river'),
      reader = await signup('moss'),
      late = await signup('pine');
    const example = {
      ...template,
      entry: { field: 'openPositions', op: 'eq', value: 0 },
      exit: { field: 'price', op: 'gt', value: 0 },
    };
    const pool = defaultMarket.address;
    const save = async (user, timeframe = '5m', strategy = example) =>
      post(user, 'library', { pool, strategy, history: demoHistory, timeframe });
    const remove = (user, path, body, code) => request(path, { user, body, method: 'DELETE' }, code);
    const { id } = await save(owner);
    const view = 'community/' + id;
    const published = 'library/' + id + '/publish';
    const live = 'library/' + id + '/live';
    const copy = view + '/copy';
    const board = () => request('community?sort=live');
    const copies = (user) => request('copies', { user });
    const {
      rows: [{ epoch }],
    } = await db.query('SELECT floor(extract(epoch from now())/300)::int*300 AS epoch');
    const bars = (end, price = 100) => ({
      candles: Array.from({ length: 480 }, (_, i) => [
        end - (480 - i) * 300,
        price,
        price,
        price,
        price,
        100,
      ]),
    });
    const cycle = (end, price) =>
      workerCycle({ now: () => end + 20, fetchBars: async () => bars(end, price) });
    let runId, copyId;
    await t.test('profile follows are private and independent of copying', async () => {
      await post(reader, 'following/river', {}, 404);
      await post(owner, live, {}, 404);
      await post(owner, published);
      await post(reader, 'following/river');
      await post(reader, 'following/river');
      await post(owner, 'following/river', {}, 400);
      assert.equal((await request('following', { user: reader })).length, 1);
      assert.deepEqual(await request('following', { user: owner }), []);
      await request('following', {}, 401);
      await remove(reader, 'following/river');
      assert.deepEqual(await request('following', { user: reader }), []);
      assert.equal((await request(view)).live, undefined);
      assert.deepEqual(await copies(reader), []);
    });
    await t.test(
      'only the owner can start a public run. A private bot or agent key cannot start copying',
      async () => {
        await post(reader, live, {}, 404);
        const { token } = await post(owner, 'tokens', {
          name: 'bot manager',
          scopes: ['read', 'bots:control', 'strategy:write'],
        });
        await request(live, { user: owner, body: {}, headers: { authorization: 'Bearer ' + token } }, 401);
        runId = (await post(owner, live, { netPnl: 1000 })).id;
        await post(owner, live, {}, 409);
        await post(null, copy, { runId, budgetUsd: 500 }, 401);
        await post(owner, copy, { runId, budgetUsd: 500 }, 400);
        for (const budgetUsd of [0, -1, 10001, null, '300', 1.5])
          await post(reader, copy, { runId, budgetUsd }, 400);
        await post(reader, copy, { runId: randomUUID(), budgetUsd: 500 }, 409);
        copyId = (await post(reader, copy, { runId, budgetUsd: 500 })).id;
        await post(reader, copy, { runId, budgetUsd: 500 }, 409);
        assert.deepEqual(await copies(owner), []);
        await post(owner, 'copies/' + copyId + '/stop', {}, 404);
        await remove(reader, 'copies/' + copyId, undefined, 404);
        assert.equal((await board()).warming.length, 1);
        assert.equal((await board()).strategies.length, 0);
        assert.equal((await request('library', { user: owner })).strategies[0].live.runId, runId);
        const time = epoch - 600;
        await db.query('UPDATE live_runs SET started_at=to_timestamp($1) WHERE id=$2', [time - 1, runId]);
        await db.query('UPDATE paper_copies SET started_at=to_timestamp($1) WHERE id=$2', [time - 1, copyId]);
        await cycle(time - 300);
        assert.equal((await request(view)).live.asOf, null);
        await cycle(time);
        assert.equal((await request(view)).live.fillCount, 0);
        assert.equal((await board()).strategies.length, 0);
      },
    );
    await t.test(
      'concurrent polls record one buy, followers start flat, and later sells close only owned positions',
      async () => {
        await Promise.all([cycle(epoch - 300), cycle(epoch - 300)]);
        const live = (await request(view)).live;
        const [{ state }] = await copies(reader);
        assert.equal(live.fillCount, 1);
        assert.equal(state.fillCount, 1);
        assert.equal(state.fills[0].price, live.fills[0].price);
        assert.ok(Math.abs(state.quantity - live.fills[0].quantity * 0.05) < 1e-9);
        assert.equal(state.fills[0].fee, 0.015);
        const newCopy = await post(late, copy, { runId, budgetUsd: 1000 });
        await db.query('UPDATE paper_copies SET started_at=to_timestamp($1) WHERE id=$2', [
          epoch - 5,
          newCopy.id,
        ]);
        await cycle(epoch, 102);
        const rank = await board();
        assert.equal(rank.strategies[0].rank, 1);
        const result = rank.strategies[0].live;
        assert.equal(result.fillCount, 2);
        assert.equal(result.fills[0].side, 'sell');
        assert.ok(result.netPnl > 0);
        assert.equal(result.asOf, epoch);
        assert.equal(rank.strategies[0].account_id, undefined);
        assert.equal(rank.strategies[0].state, undefined);
        assert.equal(JSON.stringify(rank).includes('moss'), false);
        const [mirrored] = await copies(reader);
        assert.equal(mirrored.state.closedTrades, 1);
        assert.ok(Math.abs(mirrored.state.cash - 500 - result.netPnl * 0.05) < 1e-9);
        assert.equal((await copies(late))[0].state.cash, 1000);
        await cycle(epoch, 999);
        assert.deepEqual((await copies(reader))[0], mirrored);
        await db.query("UPDATE worker_health SET heartbeat=now()-interval '3 minutes'");
        assert.equal((await board()).strategies.length, 0);
        assert.equal((await board()).warming[0].live.fresh, false);
        await cycle(epoch);
        assert.equal((await board()).strategies.length, 1);
      },
    );
    await t.test(
      'stopping, unpublishing and restarting cannot silently resume another account’s copies',
      async () => {
        await post(reader, 'copies/' + copyId + '/stop');
        await remove(reader, 'copies/' + copyId);
        assert.deepEqual(await copies(reader), []);
        await remove(owner, live, { runId: randomUUID() }, 409);
        await remove(reader, live, { runId }, 404);
        await remove(owner, published);
        await request(view, {}, 404);
        assert.equal((await board()).strategies.length, 0);
        const [frozen] = await copies(late);
        assert.equal(frozen.status, 'stopped');
        await post(owner, published);
        const next = await post(owner, live);
        assert.notEqual(runId, next.id);
        await post(reader, copy, { runId, budgetUsd: 100 }, 409);
        assert.deepEqual((await copies(late))[0], frozen);
        await post(reader, copy, { runId: next.id, budgetUsd: 500 });
        await processLive(
          { id: next.id, pool },
          async () => {
            await remove(owner, live, { runId: next.id });
            return bars(epoch);
          },
          () => epoch + 20,
        );
        assert.equal((await copies(reader))[0].status, 'stopped');
        assert.equal((await request(view)).live, undefined);
      },
    );
    await t.test(
      '15-minute and hourly runs wait for a full bar, cancel missed orders and use their own interval',
      async () => {
        for (const timeframe of ['15m', '1h']) {
          const period = periods[timeframe],
            end = Math.floor(epoch / period) * period;
          const { id } = await save(reader, timeframe);
          await post(reader, 'library/' + id + '/publish');
          const route = 'library/' + id + '/live';
          const { id: runId } = await post(reader, route);
          await db.query('UPDATE live_runs SET started_at=to_timestamp($1) WHERE id=$2', [
            end - 3 * period - 1,
            runId,
          ]);
          await cycle(end - 3 * period);
          await cycle(end - 3 * period + 300);
          const info = async () => (await request('community/' + id)).live;
          assert.equal((await info()).fillCount, 0);
          await cycle(end - period);
          assert.equal((await info()).fillCount, 0);
          await cycle(end);
          assert.equal((await info()).fillCount, 1);
          await remove(reader, route, { runId });
        }
      },
    );
  },
);
