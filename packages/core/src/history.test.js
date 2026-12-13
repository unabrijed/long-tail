import test from 'node:test';
import assert from 'node:assert/strict';
import { historyWindow, makeIndicators, ema, rsi, template, backtest } from './index.js';

const now = Date.parse('2026-05-01T17:39Z') / 1000;
const end = Date.parse('2026-05-01T17:35Z') / 1000;

test('history uses complete rolling bars and inclusive UTC calendar dates', () => {
  assert.deepEqual(historyWindow(undefined, now), { from: null, to: end });
  assert.deepEqual(historyWindow('30d', now), { from: end - 30 * 86400, to: end });
  assert.deepEqual(historyWindow('2026-04-30..2026-05-01', now), {
    from: Date.parse('2026-04-30') / 1000,
    to: end,
  });
  assert.deepEqual(historyWindow('2024-02-29..2024-02-29', now), {
    from: Date.parse('2024-02-29') / 1000,
    to: Date.parse('2024-03-01') / 1000,
  });
  for (const bad of [
    '2021-08-31..2021-09-01',
    '2026-02-29..2026-03-01',
    '2026-04-01..2026-05-01',
    '2026-05-01..2026-05-02',
    '2026-03-02..2026-03-01',
    '0d',
    '31d',
    '1.5d',
    7,
    null,
    ['1d'],
  ]) {
    assert.throws(() => historyWindow(bad, now));
  }
});

test('rolling indicators exactly match the original formulas at every prefix', () => {
  const step = makeIndicators(),
    values = [];
  for (let i = 0; i < 500; i++) {
    const price = i < 23 ? 10 : 10 + Math.sin(i / 10) - (i % 5);
    values.push(price);
    assert.deepEqual(step(price), { rsi: rsi(values), emaFast: ema(values, 9), emaSlow: ema(values, 21) });
  }
});

test('a full 30-day 5m simulation retains the original fills and returns', () => {
  const bars = Array.from({ length: 8640 }, (_, i) => {
    const p = 120 + Math.cos(i * 0.1);
    return [i * 300, p, p + 2, p - 3, p + 0.5, 10];
  });
  const result = backtest(template, bars);
  assert.equal(result.equity.length, 8640);
  assert.equal(result.decisions.length, 8640);
  assert.equal(result.fills.length, 275);
  assert.equal(result.summary.closedTrades, 137);
  assert.ok(Math.abs(result.summary.netPnl + 244.50228097684703) < 1e-8);
});
