// Run against the published site or pass a local API base. No credentials or writes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { backtest, candlesAt, defaultMarket, demoHistory, template } from '../packages/core/src/index.js';

const api = (process.argv[2] || 'https://tradebonsai.vercel.app/api').replace(/\/$/, '');
// A CLI request without Origin can succeed while the browser demo is blocked.
// Only the bundled /api deployment shares its origin with Studio.
const endpoint = new URL(api);
const browserHeaders = endpoint.pathname === '/api' ? { origin: endpoint.origin } : {};
let id = 0;
async function rpc(method, params, notification = false) {
  const response = await fetch(api + '/mcp/demo', {
    method: 'POST',
    headers: { ...browserHeaders, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: notification ? undefined : ++id, method, params }),
    signal: AbortSignal.timeout(60000),
  });
  if (response.status === 403 && browserHeaders.origin) {
    throw Error(`${method} blocked for ${endpoint.origin}. Check WEB_ORIGIN on the deployed API.`);
  }
  assert.ok(response.ok, method + ' failed with HTTP ' + response.status);
  if (notification) return;
  const { result, error } = await response.json();
  assert.ok(!error, error?.message);
  return result;
}

async function call(name, args = {}) {
  const result = await rpc('tools/call', { name, arguments: args });
  assert.ok(!result.isError, result.content[0].text);
  return JSON.parse(result.content[0].text);
}

await rpc('initialize', {
  protocolVersion: '2025-06-18',
  clientInfo: { name: 'Bonsai verification', version: '1' },
  capabilities: {},
});
await rpc('notifications/initialized', {}, true);
const tools = (await rpc('tools/list', {})).tools.map((t) => t.name).sort();
assert.deepEqual(tools, ['backtest_strategy', 'get_context']);
const { target } = await call('get_context');
assert.equal(target.pool, defaultMarket.address);
assert.equal(target.history, demoHistory);
assert.deepEqual(target.strategy, template);
console.log(target.market, target.history, 'UTC ·', template.name);
const query = new URLSearchParams({ pool: target.pool, history: target.history });
const response = await fetch(api + '/v1/candles?' + query, { signal: AbortSignal.timeout(60000) });
assert.ok(response.ok, 'Candle request failed with HTTP ' + response.status);
const data = await response.json();
assert.equal(data.pool, target.pool);
assert.equal(data.history, demoHistory);
assert.equal(data.partial, false);
assert.equal(data.candles.length, 2016);
assert.ok(data.candles.every(([time], i) => time === Date.parse(demoHistory.slice(0, 10)) / 1000 + i * 300));
const hash = createHash('sha256').update(JSON.stringify(data.candles)).digest('hex');
console.log('Data by CoinGecko API · Input SHA-256', hash);
const rows = [];
for (const timeframe of ['5m', '15m']) {
  const run = await call('backtest_strategy', { timeframe });
  assert.equal(run.context.inputSha256, hash);
  assert.equal(run.context.timeframe, timeframe);
  assert.equal(run.context.history, target.history);
  assert.equal(run.context.pool, target.pool);
  const bars = candlesAt(data.candles, timeframe);
  const replay = backtest(template, bars);
  assert.equal(run.context.candleCount, bars.length);
  assert.deepEqual(run.summary, replay.summary);
  assert.deepEqual(run.assumptions, replay.assumptions);
  assert.equal(run.fillCount, replay.fills.length);
  assert.deepEqual(run.recentFills, replay.fills.slice(-10));
  assert.equal(
    run.totalFeesUsd,
    replay.fills.reduce((total, f) => total + f.fee, 0),
  );
  rows.push({
    timeframe,
    bars: bars.length,
    fills: run.fillCount,
    feesUsd: run.totalFeesUsd.toFixed(2),
    netPnlUsd: run.summary.netPnl.toFixed(2),
    maxDrawdownPct: run.summary.maxDrawdown.toFixed(4),
  });
}
console.table(rows);
console.log('Verified both simulations against a local replay of the same candles.');
