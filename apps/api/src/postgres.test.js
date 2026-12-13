import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { template, backtest, candlesAt, defaultMarket, demoHistory } from '@tailsmith/core';
import { initialState, paperTick } from './paper.js';
test(
  'Postgres persistence, transactional deduplication, API scopes and MCP protocol',
  { skip: !process.env.TEST_DATABASE_URL, timeout: 30000 },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    const { db, migrate, lockedBot } = await import('./store.js');
    await migrate();
    const admin = randomUUID(),
      port = 14567,
      env = {
        ...process.env,
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        API_TOKEN: admin,
        COINGECKO_API_KEY: 'fixture',
        PORT: String(port),
      };
    const child = spawn(
      process.execPath,
      ['--import', './apps/api/test/mock-market.js', 'apps/api/src/server.js'],
      { env, stdio: 'ignore' },
    );
    const ids = [],
      tokenIds = [];
    let mcp;
    try {
      let ready = false;
      for (let i = 0; i < 60; i++) {
        try {
          if ((await fetch('http://127.0.0.1:' + port + '/health')).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(ready, 'API started');
      const robots = await fetch('http://127.0.0.1:' + port + '/robots.txt');
      assert.match(robots.headers.get('content-type'), /^text\/plain/);
      assert.equal(await robots.text(), 'User-agent: *\nDisallow: /\n');
      const health = await fetch('http://127.0.0.1:' + port + '/health');
      assert.equal(health.headers.get('x-robots-tag'), 'noindex, nofollow');
      const preflight = await fetch('http://127.0.0.1:' + port + '/v1/tokens/example', {
        method: 'OPTIONS',
        headers: {
          origin: env.WEB_ORIGIN || 'http://localhost:3000',
          'access-control-request-method': 'DELETE',
          'access-control-request-headers': 'authorization',
        },
      });
      assert.match(preflight.headers.get('access-control-allow-methods'), /DELETE/);
      const request = (path, method = 'GET', body, token = admin) =>
        fetch('http://127.0.0.1:' + port + path, {
          method,
          headers: {
            authorization: 'Bearer ' + token,
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      assert.equal((await request('/v1/bots', 'GET', undefined, 'wrong')).status, 401);
      const created = await request('/v1/bots', 'POST', {
        pool: 'So11111111111111111111111111111111111111112',
        strategy: template,
      });
      assert.equal(created.status, 201);
      const { id } = await created.json();
      ids.push(id);
      assert.equal((await request('/v1/bots/' + id + '/start', 'POST', {})).status, 200);
      await db.query("UPDATE bots SET state=jsonb_set(state,'{pending}','\"buy\"'::jsonb) WHERE id=$1", [id]);
      await request('/v1/bots/' + id + '/start', 'POST', {});
      assert.equal(
        (await db.query('SELECT state FROM bots WHERE id=$1', [id])).rows[0].state.pending,
        'buy',
        'repeated start is idempotent',
      );
      const bars = Array.from({ length: 20 }, (_, i) => [i * 300, 100, 101, 99, 100, 100]);
      const tick = () =>
        lockedBot(id, async (c, b) => {
          const r = paperTick(template, b.state, bars, 6000);
          if (r) {
            await c.query(
              'INSERT INTO decisions(bot_id,event_key,payload) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
              [id, String(r.decision.time), r.decision],
            );
            await c.query('UPDATE bots SET state=$2 WHERE id=$1', [id, r.state]);
          }
        });
      await Promise.all([tick(), tick()]);
      await tick();
      assert.equal(
        Number((await db.query('SELECT count(*) FROM decisions WHERE bot_id=$1', [id])).rows[0].count),
        1,
      );
      const row = (await db.query('SELECT state FROM bots WHERE id=$1', [id])).rows[0];
      assert.equal(row.state.lastCandle, 5700);
      const tr = await request('/v1/tokens', 'POST', { name: 'integration-test', scopes: ['read'] });
      const token = await tr.json();
      tokenIds.push(token.id);
      assert.equal((await request('/v1/bots', 'GET', undefined, token.token)).status, 200);
      assert.equal((await request('/v1/bots/' + id + '/stop', 'POST', {}, token.token)).status, 403);
      const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
      const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
      mcp = new Client({ name: 'test', version: '1.0.0' });
      await mcp.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: ['packages/mcp/src/index.js'],
          env: {
            ...process.env,
            TAILSMITH_API_URL: 'http://127.0.0.1:' + port,
            TAILSMITH_API_TOKEN: token.token,
          },
        }),
      );
      assert.ok((await mcp.listTools()).tools.some((t) => t.name === 'control_bot'));
      const listed = await mcp.callTool({ name: 'list_bots', arguments: {} });
      assert.equal(listed.isError, false);
      const { StreamableHTTPClientTransport } =
        await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
      const demo = new Client({ name: 'judge', version: '1.0.0' });
      const demoUrl = new URL('http://127.0.0.1:' + port + '/mcp/demo');
      assert.equal((await fetch(demoUrl)).status, 405);
      assert.equal(
        (
          await fetch(demoUrl, {
            method: 'POST',
            headers: { origin: 'https://outside.example', 'content-type': 'application/json' },
            body: '{}',
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await fetch(new URL('/mcp', demoUrl), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          })
        ).status,
        401,
      );
      assert.equal((await request('/mcp', 'POST', {})).status, 403);
      try {
        await demo.connect(new StreamableHTTPClientTransport(demoUrl));
        assert.deepEqual((await demo.listTools()).tools.map((t) => t.name).sort(), [
          'backtest_strategy',
          'get_context',
        ]);
        const context = JSON.parse(
          (await demo.callTool({ name: 'get_context', arguments: {} })).content[0].text,
        );
        assert.equal(context.target.pool, defaultMarket.address);
        assert.equal(context.target.history, demoHistory);
        assert.deepEqual(context.target.strategy, template);
        const runDemo = async (timeframe) => {
          const reply = await demo.callTool({ name: 'backtest_strategy', arguments: { timeframe } });
          assert.ok(!reply.isError, reply.content[0].text);
          return JSON.parse(reply.content[0].text);
        };
        const [short, long] = await Promise.all([runDemo('5m'), runDemo('15m')]);
        assert.equal(short.context.candleCount, 2016);
        assert.equal(long.context.candleCount, 672);
        assert.equal(long.context.source, 'CoinGecko API');
        assert.ok(long.context.poolUrl.endsWith(defaultMarket.address));
        assert.equal(long.context.inputSha256, short.context.inputSha256);
        assert.ok(long.lastExecution);
        assert.equal(long.lastExecution.signalTime + 900, long.lastExecution.fill.time);
        assert.equal(long.lastExecution.conditions.passed, true);
        for (const args of [
          { timeframe: '1h' },
          { timeframe: '5m', pool: defaultMarket.address },
          { timeframe: '5m', history: '7d' },
          { timeframe: '15m', strategy: template },
          { timeframe: '15m', assumptions: { feeBps: 0 } },
        ]) {
          assert.ok((await demo.callTool({ name: 'backtest_strategy', arguments: args })).isError);
        }
        for (const name of [
          'list_bots',
          'inspect_decisions',
          'create_bot',
          'control_bot',
          'search_markets',
        ]) {
          assert.ok((await demo.callTool({ name, arguments: {} })).isError);
        }
      } finally {
        await demo.close();
      }
      const remote = new Client({ name: 'remote-test', version: '1.0.0' });
      const target = {
        pool: 'So11111111111111111111111111111111111111112',
        strategy: template,
        timeframe: '15m',
        history: '2025-01-01..2025-01-30',
      };
      const issue = async (bound, scopes) => {
        const response = await request('/v1/tokens', 'POST', { name: 'bound-test', scopes, target: bound });
        assert.equal(response.status, 200);
        const issued = await response.json();
        tokenIds.push(issued.id);
        return issued;
      };
      const bound = await issue(target, ['read']);
      const endpoint = new URL('http://127.0.0.1:' + port + '/mcp');
      try {
        await remote.connect(
          new StreamableHTTPClientTransport(endpoint, {
            requestInit: { headers: { authorization: 'Bearer ' + bound.token } },
          }),
        );
        const tools = (await remote.listTools()).tools.map((t) => t.name);
        assert.ok(
          tools.includes('search_markets') &&
            tools.includes('backtest_strategy') &&
            !tools.includes('create_bot'),
        );
        const context = await remote.callTool({ name: 'get_context', arguments: {} });
        assert.deepEqual(JSON.parse(context.content[0].text).target, target);
        const path = '/v1/candles?pool=' + target.pool + '&history=';
        assert.equal((await request(path + '31d')).status, 400);
        const stream = await fetch(new URL(path + target.history, endpoint), {
          headers: { accept: 'application/x-ndjson' },
        });
        const lines = (await stream.text())
          .trim()
          .split('\n')
          .map((row) => JSON.parse(row));
        assert.equal(lines.length, 9);
        assert.deepEqual(lines[0], { loaded: 1000, total: 8640 });
        const candles = lines.at(-1).candles;
        assert.equal(candles.length, 8640);
        const run = async (args) => {
          const reply = await remote.callTool({ name: 'backtest_strategy', arguments: args });
          assert.equal(reply.isError, false);
          return JSON.parse(reply.content[0].text);
        };
        const inherited = await run({});
        assert.equal(inherited.context.history, target.history);
        assert.equal(inherited.context.candleCount, 2880);
        assert.deepEqual(inherited.summary, backtest(template, candlesAt(candles, '15m')).summary);
        const override = await run({ timeframe: '5m', history: '7d' });
        assert.equal(override.context.candleCount, 2016);
        assert.equal(override.context.history, '7d');
        const same = await run({ timeframe: '15m', history: demoHistory });
        assert.deepEqual(
          same.summary,
          (
            await (
              await request('/v1/backtests', 'POST', {
                pool: defaultMarket.address,
                strategy: template,
                timeframe: '15m',
                history: demoHistory,
              })
            ).json()
          ).summary,
        );
        const rejected = await remote.callTool({
          name: 'backtest_strategy',
          arguments: { strategy: { ...template, orderUsd: 25 } },
        });
        assert.equal(rejected.isError, true);
        assert.equal((await request('/v1/bots', 'POST', {}, bound.token)).status, 403);
        assert.equal((await request('/v1/tokens/' + bound.id, 'DELETE')).status, 200);
        assert.equal((await request('/mcp', 'POST', {}, bound.token)).status, 401);
      } finally {
        await remote.close();
      }
      const scoped = await issue({ ...target, strategy: { ...template, orderUsd: 13 } }, [
        'read',
        'bots:control',
        'strategy:write',
      ]);
      const createdBound = await request('/v1/bots', 'POST', {}, scoped.token);
      assert.equal(createdBound.status, 201);
      const second = (await createdBound.json()).id;
      ids.push(second);
      assert.deepEqual(
        (await (await request('/v1/bots', 'GET', undefined, scoped.token)).json()).map((bot) => bot.id),
        [second],
      );
      assert.equal((await request('/v1/bots/' + id + '/stop', 'POST', {}, scoped.token)).status, 404);
      assert.equal((await request('/v1/bots/' + second + '/pause', 'POST', {}, scoped.token)).status, 200);
      assert.deepEqual(
        await (await request('/v1/bots/' + id + '/decisions', 'GET', undefined, scoped.token)).json(),
        [],
      );
      assert.equal((await request('/v1/bots', 'POST', { pool: 'A'.repeat(44) }, scoped.token)).status, 403);
      assert.equal(
        (await request('/v1/backtests', 'POST', { strategy: template }, scoped.token)).status,
        403,
      );
      assert.equal((await request('/v1/tokens/' + token.id, 'DELETE')).status, 200);
      assert.equal((await request('/v1/bots', 'GET', undefined, token.token)).status, 401);
      await request('/v1/bots/' + id + '/pause', 'POST', {});
      assert.equal((await db.query('SELECT status FROM bots WHERE id=$1', [id])).rows[0].status, 'paused');
    } finally {
      await mcp?.close();
      child.kill('SIGTERM');
      await new Promise((r) => (child.exitCode !== null ? r() : child.once('exit', r)));
      for (const id of ids) {
        await db.query('DELETE FROM decisions WHERE bot_id=$1', [id]);
        await db.query('DELETE FROM bots WHERE id=$1', [id]);
      }
      for (const id of tokenIds) await db.query('DELETE FROM agent_tokens WHERE id=$1', [id]);
      await db.end();
    }
  },
);
