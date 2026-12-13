import { createHash } from 'node:crypto';
import { backtest, candlesAt, defaultMarket, demoHistory, periods, template } from '@tailsmith/core';
import { candlesFor } from './market.js';
import { resolveTarget } from './target.js';

export const demoContext = {
  scopes: ['backtest'],
  target: {
    market: defaultMarket.name + ' · ' + defaultMarket.dex,
    pool: defaultMarket.address,
    strategy: template,
    history: demoHistory,
    timeframe: '5m',
  },
  timeframes: ['5m', '15m'],
  network: 'solana',
  permissions: 'Fixed historical simulation only. No bot, account or trading access.',
};

// Evidence for a single execution keeps tool responses small, even on long runs.
function lastExecution(result, candles) {
  const fill = result.fills.at(-1);
  if (!fill) return null;
  const index = candles.findIndex(([time]) => time === fill.time);
  const signal = result.decisions[index - 1];
  return {
    signalTime: signal.time,
    reason: signal.reason,
    conditions: signal.action === 'buy' ? signal.entry : signal.exit,
    nextOpen: candles[index][1],
    fill,
  };
}

export async function runBacktest(body, target, { requireComplete = false } = {}) {
  const { strategy, pool } = resolveTarget(body, target);
  const timeframe = body?.timeframe ?? target?.timeframe ?? '5m';
  if (typeof timeframe !== 'string' || !Object.hasOwn(periods, timeframe)) throw Error('Invalid timeframe');
  const history = body?.history === undefined ? (target?.history ?? 'recent') : body.history;
  const data = await candlesFor(pool, history);
  if (requireComplete && data.partial)
    throw Error('CoinGecko returned an incomplete week. Retry before comparing intervals.');
  const candles = candlesAt(data.candles, timeframe);
  if (candles.length < 16)
    throw Error(
      'Not enough complete ' +
        timeframe +
        ' candles. Choose a shorter interval or a market with more history.',
    );
  const result = backtest(strategy, candles, body?.assumptions);
  const context = {
    source: data.source,
    sourceUrl: 'https://www.coingecko.com/en/api',
    poolUrl: 'https://www.geckoterminal.com/solana/pools/' + pool,
    network: 'solana',
    currency: 'USD',
    fetchedAt: data.fetchedAt,
    inputTimeframe: data.timeframe,
    inputCandleCount: data.candles.length,
    inputSha256: createHash('sha256').update(JSON.stringify(data.candles)).digest('hex'),
    pool,
    strategyName: strategy.name,
    timeframe,
    history,
    partial: data.partial,
    candleCount: candles.length,
    from: candles[0][0],
    to: candles.at(-1)[0],
  };
  if (body?.detail !== 'summary') return { ...result, context };
  const { summary, assumptions, fills, mode } = result;
  return {
    context,
    mode,
    summary,
    assumptions,
    fillCount: fills.length,
    totalFeesUsd: fills.reduce((total, fill) => total + fill.fee, 0),
    recentFills: fills.slice(-10),
    lastExecution: lastExecution(result, candles),
  };
}

export function runDemo(timeframe) {
  if (!demoContext.timeframes.includes(timeframe)) throw Error('Choose 5m or 15m');
  return runBacktest({ timeframe, detail: 'summary' }, demoContext.target, { requireComplete: true });
}
