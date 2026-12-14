import { rsi, ema, evaluate, validate, periods } from '@tailsmith/core';
export function initialState(capital = 10000) {
  return {
    cash: capital,
    quantity: 0,
    cost: 0,
    closedTrades: 0,
    lastClose: null,
    lastCandle: null,
    pending: null,
    realizedPnl: 0,
    capital,
  };
}
export function paperTick(strategy, previous, candles, now = Date.now() / 1000, timeframe = '5m') {
  const period = periods[timeframe];
  if (!Number.isFinite(period)) throw Error('Unknown candle interval');
  validate(strategy);
  const state = structuredClone(previous);
  const bar = candles.at(-1);
  // The worker polls every 30s. A processed bar stays current until the next
  // close plus the provider's two-minute grace period. Never fill a late bar.
  if (bar && bar[0] === state.lastCandle && now <= bar[0] + 2 * period + 120) return null;
  if (!bar || bar[0] + period > now || now - (bar[0] + period) > 120)
    throw new Error('Waiting for a fresh completed ' + period / 60 + '-minute candle');
  if (state.lastCandle !== null && bar[0] <= state.lastCandle) return null;
  const [time, , , , price, volume] = bar;
  if (!Number.isFinite(price) || price <= 0) throw new Error('Invalid market price');
  const gap = state.lastCandle !== null && time - state.lastCandle > period;
  let fill = null,
    executionNote = null;
  if (gap) {
    state.pending = null;
    executionNote = 'Missed candle interval: pending intent cancelled; no retroactive fills';
  }
  if (state.pending && volume > 0) {
    if (state.pending === 'buy') {
      const spend = Math.min(
        strategy.orderUsd,
        state.cash / 1.003,
        Math.max(0, strategy.maxExposureUsd - state.quantity * price),
      );
      if (spend > 0) {
        const fillPrice = price * 1.005,
          quantity = spend / fillPrice,
          fee = spend * 0.003;
        state.cash -= spend + fee;
        state.quantity += quantity;
        state.cost += spend + fee;
        fill = { side: 'buy', quantity, price: fillPrice, fee };
      }
    } else if (state.pending === 'sell' && state.quantity > 0) {
      const fillPrice = price * 0.995,
        gross = state.quantity * fillPrice,
        fee = gross * 0.003,
        pnl = gross - fee - state.cost;
      fill = { side: 'sell', quantity: state.quantity, price: fillPrice, fee, pnl };
      state.cash += gross - fee;
      state.quantity = 0;
      state.cost = 0;
      state.realizedPnl += pnl;
      state.closedTrades++;
      state.lastClose = time;
    }
  }
  state.pending = null;
  const values = candles.map((c) => c[4]);
  const context = {
    price,
    rsi: rsi(values),
    emaFast: ema(values, 9),
    emaSlow: ema(values, 21),
    openPositions: state.quantity > 0 ? 1 : 0,
    closedTrades: state.closedTrades,
    unrealizedPnl: state.cost ? ((state.quantity * price - state.cost) / state.cost) * 100 : 0,
    barsSinceClose: state.lastClose === null ? 100000 : Math.floor((time - state.lastClose) / period),
  };
  const entry = evaluate(strategy.entry, context),
    exit = evaluate(strategy.exit, context);
  let reason = 'Entry conditions not met';
  if (state.quantity > 0 && exit.passed) {
    state.pending = 'sell';
    reason = 'Exit conditions met';
  } else if (entry.passed) {
    if (state.quantity * price >= strategy.maxExposureUsd) reason = 'Exposure limit reached';
    else if (state.cash < 1) reason = 'Insufficient paper balance';
    else {
      state.pending = 'buy';
      reason = 'Entry conditions met';
    }
  }
  state.lastCandle = time;
  state.markPrice = price;
  return {
    state,
    decision: {
      time,
      observedAt: now,
      action: state.pending || 'wait',
      reason,
      context,
      entry,
      exit,
      fill,
      executionNote,
      mode: 'forward paper simulation',
      assumptions: {
        feeBps: 30,
        slippageBps: 50,
        fill: 'Next observed closed candle price, not an executable quote',
        historicalLiquidity: 'Not evaluated',
      },
    },
  };
}
