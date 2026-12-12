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
