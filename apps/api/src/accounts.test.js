import { isolatedDatabase } from '../test/database.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { defaultMarket, demoHistory, template } from '@tailsmith/core';

const origin = 'https://test.bonsai.invalid';
const password = randomUUID();
const suffix = randomUUID().replaceAll('-', '').slice(0, 10);
const names = ['first_' + suffix, 'second_' + suffix];
const credentials = { handle: names[0], password };

test('personal workspaces', { skip: !process.env.TEST_DATABASE_URL, timeout: 60000 }, async (t) => {
  const database = await isolatedDatabase(process.env.TEST_DATABASE_URL);
  process.env.DATABASE_URL = database.url;
  process.env.WEB_ORIGIN = origin;
  process.env.API_TOKEN = randomUUID();
  process.env.COINGECKO_API_KEY = 'fixture';
  await import('../test/mock-market.js');
  const { db, migrate } = await import('./store.js');
  const { hash } = await import('./auth.js');
  const { app } = await import('./app.js');
  app.log.level = 'silent';
  await migrate();
  const ip = 'test-' + suffix;
  function call(path, { user, method, body, headers } = {}) {
    return app.inject({
      method: method ?? (body ? 'POST' : 'GET'),
      url: '/v1/' + path,
      remoteAddress: ip,
      payload: body,
      headers: { origin, ...(user && { cookie: user.cookie, 'x-bonsai-user': user.handle }), ...headers },
    });
  }
  async function request(path, options, status = 200) {
    const res = await call(path, options);
    assert.equal(
      res.statusCode,
      status,
      path + ' returned ' + res.statusCode + (res.statusCode >= 400 ? ' ' + res.body : ''),
    );
    return res.json();
  }
  function post(user, path, body = {}, status) {
    return request(path, { user, body }, status);
  }
  async function signIn(handle, action = 'signup') {
    const res = await call('account/' + action, { body: { handle, password } });
    assert.equal(res.statusCode, action === 'signup' ? 201 : 200);
    const header = res.headers['set-cookie'];
    assert.match(
      header,
      /^__Host-bonsai=[a-f0-9]{64}; Max-Age=1209600; Path=\/; HttpOnly; SameSite=Strict; Secure$/,
    );
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.deepEqual(res.json().account, { handle, displayName: handle, bio: '' });
    return { cookie: header.split(';')[0], handle };
  }
  let first, second;
  t.after(async () => {
    await app.close();
    await db.end();
    await database.close();
  });
  await t.test('signup, login, profile, cookie handling and origin checks', async () => {
    assert.equal((await request('account')).account, null);
    for (const source of ['null', 'https://elsewhere.example', '']) {
      await request('account/signup', { body: credentials, headers: { origin: source } }, 403);
    }
    await post(null, 'account/signup', { ...credentials, password: 'short' }, 400);
    first = await signIn(names[0]);
    second = await signIn(names[1]);
    await post(null, 'account/signup', { ...credentials, handle: names[0].toUpperCase() }, 409);
    await post(null, 'account/login', { ...credentials, password: randomUUID() }, 401);
    const stored = (
      await db.query(
        'SELECT s.hash, a.password_hash FROM accounts a JOIN sessions s ON a.id=s.account_id WHERE a.handle=ANY($1)',
        [names],
      )
    ).rows;
    assert.equal(stored.length, 2);
    assert.notEqual(stored[0].password_hash, stored[1].password_hash);
    assert.ok(stored.every((r) => !r.password_hash.includes(password)));
    assert.ok(stored.some((r) => r.hash === hash(first.cookie.split('=')[1])));
    const body = { displayName: 'Trader one', bio: 'Building RSI strategies' };
    await request(
      'account/profile',
      { user: first, body, headers: { origin: 'https://foreign.example' } },
      403,
    );
    await request('account/profile', { user: first, body, headers: { 'x-bonsai-user': names[1] } }, 409);
    await request('tokens', { user: first, headers: { 'x-bonsai-user': names[1] } }, 409);
    assert.equal((await request('account', { user: first })).account.displayName, names[0]);
    const other = await signIn(names[0], 'login');
    assert.deepEqual((await post(first, 'account/profile', body)).account, { ...body, handle: names[0] });
    assert.equal((await request('account', { user: other })).account.bio, body.bio);
    assert.equal((await request('account', { user: second })).account.bio, '');
    await post(first, 'account/password', { current: randomUUID(), password: randomUUID() }, 400);
    await post(first, 'account/password', { current: password, password: randomUUID() });
    await request('bots', { user: other }, 401);
    await post(null, 'account/login', credentials, 401);
  });
  await t.test('bot and agent scopes stay with their owner even with mixed credentials', async () => {
    const pool = defaultMarket.address;
    const { id } = await post(first, 'bots', { pool, strategy: template }, 201);
    const key = await post(first, 'tokens', {
      name: 'A scoped agent',
      scopes: ['read'],
      target: { pool, strategy: template },
    });
    const headers = { authorization: 'Bearer ' + key.token };
    const own = await request('bots', { user: first });
    assert.equal(own[0].id, id);
    assert.equal((await request('bots', { user: second, headers }))[0].id, id);
    assert.deepEqual(await request('bots', { user: second }), []);
    await post(second, 'bots/' + id + '/start', {}, 404);
    await db.query("INSERT INTO decisions(bot_id,event_key,payload) VALUES($1,'fixture','{}')", [id]);
    assert.equal((await request('bots/' + id + '/decisions', { user: first })).length, 1);
    assert.deepEqual(await request('bots/' + id + '/decisions', { user: second }), []);
    await request('bots/' + id + '/start', { user: first, headers, body: {} }, 403);
    await request('tokens', { user: first, headers }, 403);
    await request('bots', { user: first, headers: { authorization: 'Bearer invalid' } }, 401);
    await request('bots/' + id + '/start', { user: first, headers: { origin: '' }, body: {} }, 403);
    assert.equal((await post(first, 'bots/' + id + '/start')).status, 'running');
    await request('bots/' + id, { user: first, method: 'DELETE' }, 409);
    assert.equal((await post(first, 'bots/' + id + '/stop')).status, 'stopped');
    await request('bots/' + id, { user: second, method: 'DELETE' }, 404);
    await request('bots/' + id, { user: first, headers, method: 'DELETE' }, 401);
    assert.deepEqual(await request('tokens', { user: second }), []);
    await request('tokens/' + key.id, { user: second, method: 'DELETE' });
    assert.equal((await request('agent/context', { headers })).target.pool, pool);
    assert.equal(
      (
        await app.inject({
          url: '/mcp',
          method: 'POST',
          headers: { origin, cookie: first.cookie },
          payload: {},
        })
      ).statusCode,
      401,
    );
    await request('tokens/' + key.id, { user: first, method: 'DELETE' });
    await request('bots', { headers }, 401);
    await request('bots/' + id, { user: first, method: 'DELETE' });
    assert.deepEqual(await request('bots', { user: first }), []);
    assert.equal((await db.query('SELECT 1 FROM decisions WHERE bot_id=$1', [id])).rowCount, 0);
  });
  await t.test('private saves, reproducible rankings and independent copies', async () => {
    const pool = defaultMarket.address;
    const body = {
      pool,
      strategy: { ...template, notes: 'private' },
      timeframe: '15m',
      history: demoHistory,
    };
    const candles = await request('candles?pool=' + pool + '&history=' + demoHistory);
    const { inputSha256 } = candles;
    const fake = { netPnl: 9999999 };
    await post(first, 'library', { ...body, inputSha256: '0'.repeat(64) }, 409);
    const saved = await post(first, 'library', {
      ...body,
      inputSha256,
      summary: fake,
      benchmark: fake,
      assumptions: { capital: 999 },
    });
    const { id } = saved;
    assert.equal(saved.published_at, null);
    assert.deepEqual(saved.strategy, template);
    assert.deepEqual(await request('library', { user: second }), { strategies: [], runs: [] });
    const library = await request('library', { user: first });
    assert.equal(library.strategies.length, 1);
    assert.equal(library.runs.length, 1);
    const { report } = library.runs[0];
    assert.equal(report.assumptions.capital, 10000);
    assert.equal(report.context.inputSha256, inputSha256);
    assert.equal(report.context.candleCount, 672);
    assert.notEqual(report.summary.netPnl, fake.netPnl);
    await request('community/' + id, {}, 404);
    assert.deepEqual((await request('community?trader=' + first.handle)).strategies, []);
    await post(second, 'library/' + id + '/publish', {}, 404);
    await post(second, 'community/' + id + '/clone', {}, 404);
    await request('library/' + id, { user: second, method: 'DELETE' }, 404);
    await request('library', { headers: { authorization: 'Bearer ' + process.env.API_TOKEN } }, 401);
    const key = await post(first, 'tokens', {
      name: 'Scoped',
      scopes: ['read', 'strategy:write', 'bots:control'],
    });
    await request(
      'library/' + id + '/publish',
      { user: first, body: {}, headers: { authorization: 'Bearer ' + key.token } },
      401,
    );
    const published = await post(first, 'library/' + id + '/publish', { benchmark: fake });
    assert.equal(published.benchmark.netPnl, report.summary.netPnl);
    assert.equal(published.benchmark.inputSha256, inputSha256);
    assert.ok(published.benchmark.fillCount > 0);
    const shared = await request('community/' + id);
    assert.equal(shared.trader.handle, first.handle);
    assert.deepEqual(
      Object.keys(shared).sort(),
      ['id', 'benchmark', 'market', 'published_at', 'strategy', 'timeframe', 'trader'].sort(),
    );
    assert.deepEqual(Object.keys(shared.trader).sort(), ['bio', 'displayName', 'handle']);
    assert.equal((await request('community?trader=' + first.handle)).strategies[0].id, id);
    assert.equal(
      (await request('community?sort=ranked&pool=' + pool)).strategies.find((s) => s.id === id).rank,
      1,
    );
    const other = await post(first, 'library', { ...body, timeframe: '5m' });
    await post(first, 'library/' + other.id + '/publish');
    assert.equal(
      (await request('community?sort=ranked')).strategies.filter((s) => s.trader.handle === first.handle)
        .length,
      1,
    );
    const copy = await post(second, 'community/' + id + '/clone');
    assert.notEqual(copy.id, id);
    assert.deepEqual(copy.strategy, shared.strategy);
    assert.equal(copy.published_at, null);
    assert.equal((await request('library', { user: second })).runs.length, 0);
    assert.equal((await post(second, 'library', body)).id, copy.id);
    await post(second, 'library/' + copy.id + '/publish');
    const duplicate = await post(second, 'community/' + id + '/clone');
    assert.notEqual(duplicate.id, copy.id);
    assert.equal(duplicate.published_at, null);
    assert.equal(duplicate.strategy.name, template.name + ' (copy)');
    assert.equal((await request('community/' + copy.id)).trader.handle, second.handle);
    await request('library/' + id + '/publish', { user: second, method: 'DELETE' }, 404);
    await request('library/' + id + '/publish', { user: first, method: 'DELETE' });
    await request('community/' + id, {}, 404);
    await request('library/' + id, { user: first, method: 'DELETE' });
    assert.equal((await request('library', { user: first })).runs.length, 0);
    assert.deepEqual(
      (await request('library', { user: second })).strategies.map((s) => s.id).sort(),
      [copy.id, duplicate.id].sort(),
    );
  });
  await t.test('an account can publish a no-fill strategy without earning a rank', async () => {
    const pool = defaultMarket.address;
    const settings = {
      pool,
      history: '7d',
      timeframe: '5m',
      strategy: { ...template, name: 'No trades', entry: { field: 'price', op: 'lt', value: 0 } },
    };
    const saved = await post(first, 'library', settings);
    const shared = await post(first, 'library/' + saved.id + '/publish');
    assert.equal(shared.benchmark.fillCount, 0);
    assert.equal((await request('community/' + saved.id)).history, undefined);
    const ranking = await request('community?sort=ranked&pool=' + pool);
    assert.ok(!ranking.strategies.find((s) => s.id === saved.id));
    await request('community?page=0', {}, 400);
    await request('community?pool=invalid', {}, 400);
    await request('community?sort=random', {}, 400);
    await request('community?trader=' + first.handle + '&trader=' + second.handle, {}, 400);
    await request('library/' + saved.id, { user: first, method: 'DELETE' });
  });
  await t.test('existing scores prevent rankings on revised input data', async () => {
    const pool = defaultMarket.address;
    const { id } = await post(second, 'library', {
      pool,
      history: 'recent',
      timeframe: '1h',
      strategy: template,
    });
    await db.query('UPDATE benchmark_inputs SET input_hash=$2 WHERE pool=$1', [pool, 'f'.repeat(64)]);
    await post(second, 'library/' + id + '/publish', {}, 409);
    await request('community/' + id, {}, 404);
  });
  await t.test('account creation respects the shared database attempt budget', async () => {
    await db.query('UPDATE auth_attempts SET attempts=8 WHERE bucket=$1', [hash('signup:' + ip)]);
    await post(null, 'account/signup', { handle: 'limited_' + suffix, password }, 429);
  });
  await t.test('logout revokes the session, and expired cookies are rejected', async () => {
    const logout = await call('account/logout', { user: first, body: {} });
    assert.equal(logout.statusCode, 200);
    assert.match(logout.headers['set-cookie'], /Max-Age=0/);
    await request('bots', { user: first }, 401);
    await db.query("UPDATE sessions SET expires_at=now()-interval '1 day' WHERE hash=$1", [
      hash(second.cookie.split('=')[1]),
    ]);
    await request('bots', { user: second }, 401);
    assert.equal((await request('account', { user: second })).account, null);
  });
});
