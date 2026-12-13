import test from 'node:test';
import assert from 'node:assert/strict';
import { portfolio } from './portfolio.js';

test('portfolio uses separate paper balances and includes marked paused positions', () => {
  const data = portfolio([
    { status: 'running', state: { capital: 10000, cash: 10010, quantity: 0, cost: 0, realizedPnl: 10 } },
    {
      status: 'paused',
      state: { capital: 10000, cash: 9800, quantity: 2, cost: 200, markPrice: 90, realizedPnl: 0 },
    },
    {
      status: 'stopped',
      state: { capital: 10000, cash: 9500, quantity: 1, cost: 500, markPrice: 505, realizedPnl: 0 },
    },
  ]);
  assert.equal(data.running, 1);
  assert.equal(data.capital, 30000);
  assert.equal(data.equity, 29995);
  assert.equal(data.cash, 29310);
  assert.equal(data.realizedPnl, 10);
  assert.equal(data.openPnl, -15);
  assert.equal(data.netPnl, -5);
});
test('unpriced open positions do not masquerade as zero or a realized loss', () => {
  const data = portfolio([
    { status: 'paused', state: { capital: 10000, cash: 9000, quantity: 1, cost: 1000, realizedPnl: 0 } },
  ]);
  assert.equal(data.equity, null);
  assert.equal(data.openPnl, null);
  assert.equal(data.netPnl, null);
  assert.equal(data.cash, 9000);
  assert.equal(portfolio([]).equity, 0);
});
