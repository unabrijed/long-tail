import test from 'node:test';
import assert from 'node:assert/strict';
import { template } from '@tailsmith/core';
import { resolveTarget, tokenTarget } from './target.js';

const pool = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
const strategy = template;
test('a market or strategy can be bound separately and missing inputs fail clearly', () => {
  assert.deepEqual(resolveTarget({ pool }, tokenTarget({ strategy })), { pool, strategy });
  assert.deepEqual(resolveTarget({ strategy }, tokenTarget({ pool })), { pool, strategy });
  assert.deepEqual(resolveTarget({ pool, strategy }, null), { pool, strategy });
  assert.throws(() => resolveTarget({}, tokenTarget({ pool })), /strategy/);
  assert.throws(() => resolveTarget({}, tokenTarget({ strategy })), /market/);
  assert.throws(() => tokenTarget({}), /Choose/);
  assert.throws(() => tokenTarget({ pool, timeframe: '5s' }), /timeframe/);
  assert.throws(() => tokenTarget({ strategy: {} }), /version/);
});
test('a fixed credential rejects overrides regardless of strategy name', () => {
  const target = tokenTarget({ pool, strategy });
  assert.deepEqual(resolveTarget({}, target), { pool, strategy });
  assert.throws(() => resolveTarget({ pool: 'A'.repeat(44) }, target), { statusCode: 403 });
  assert.throws(() => resolveTarget({ strategy: { ...strategy, orderUsd: 300 } }, target), {
    statusCode: 403,
  });
});

test('agent history is optional, bounded and stored independently of permissions', () => {
  assert.deepEqual(tokenTarget({ pool }), { pool });
  for (const history of ['recent', '14d', '2024-10-01..2024-10-14']) {
    assert.deepEqual(tokenTarget({ pool, history }), { pool, history });
  }
  assert.throws(() => tokenTarget({ strategy, history: '31d' }), /30d/);
  assert.throws(() => tokenTarget({ history: '1d' }), /market or strategy/);
});
