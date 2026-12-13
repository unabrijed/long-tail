import { isDeepStrictEqual } from 'node:util';
import { validate, periods, historyWindow } from '@tailsmith/core';
import { validAddress } from './market.js';

export function tokenTarget(input) {
  if (input === undefined) return null; // Existing workspace credentials
  if (!input || typeof input !== 'object' || (!('pool' in input) && !('strategy' in input)))
    throw Error('Choose a market or strategy');
  const target = {};
  if ('pool' in input) {
    if (!validAddress(input.pool)) throw Error('Choose a valid Solana market');
    target.pool = input.pool;
    if (typeof input.market === 'string') target.market = input.market.slice(0, 160);
  }
  if ('strategy' in input) target.strategy = validate(input.strategy);
  if ('history' in input) {
    historyWindow(input.history);
    target.history = input.history;
  }
  if ('timeframe' in input) {
    if (typeof input.timeframe !== 'string' || !Object.hasOwn(periods, input.timeframe))
      throw Error('Invalid timeframe');
    target.timeframe = input.timeframe;
  }
  return target;
}

export function resolveTarget(body, target) {
  const pool = body?.pool === undefined ? target?.pool : body.pool;
  const strategy = body?.strategy === undefined ? target?.strategy : body.strategy;
  if (
    (target?.pool && pool !== target.pool) ||
    (target?.strategy && !isDeepStrictEqual(strategy, target.strategy))
  ) {
    throw Object.assign(Error('Market or strategy outside this credential’s access'), { statusCode: 403 });
  }
  if (!validAddress(pool))
    throw Error('Choose a Solana market using search_markets and pass its pool address');
  if (!strategy) throw Error('Pass a strategy or use a credential bound to a strategy');
  return { pool, strategy: validate(strategy) };
}

// Keep the same ownership and target checks on reads, decisions and state changes.
export const botFilter = 'owner=$1 AND ($2::text IS NULL OR pool=$2) AND ($3::jsonb IS NULL OR strategy=$3)';
export function botParams({ owner, target }) {
  return [owner, target?.pool ?? null, target?.strategy ?? null];
}
