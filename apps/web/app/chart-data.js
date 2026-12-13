import { makeIndicators } from '@tailsmith/core';

export const minimumBars = { emaFast: 9, emaSlow: 21, rsi: 15 };

export function strategyIndicators(strategy) {
  const fields = new Set(),
    levels = new Set();
  function visit(rule) {
    const group = rule.all || rule.any;
    if (group) return group.forEach(visit);
    fields.add(rule.field);
    if (rule.field === 'rsi' && rule.value >= 0 && rule.value <= 100) levels.add(rule.value);
  }
  if (strategy) {
    visit(strategy.entry);
    visit(strategy.exit);
  }
  return {
    defaults: {
      line: false,
      volume: true,
      trades: true,
      equity: true,
      emaFast: fields.has('emaFast'),
      emaSlow: fields.has('emaSlow'),
      rsi: fields.has('rsi'),
    },
    thresholds: levels.size ? [...levels].sort((a, b) => a - b) : [30, 70],
  };
}

export function chartData(bars) {
  const data = { candles: [], line: [], volume: [], emaFast: [], emaSlow: [], rsi: [] };
  const index = new Map();
  const step = makeIndicators();
  for (const [time, open, high, low, close, volume] of bars) {
    index.set(time, data.candles.length);
    data.candles.push({ time, open, high, low, close });
    data.line.push({ time, value: close });
    data.volume.push({ time, value: volume, color: close >= open ? '#3bd3a161' : '#ff798061' });
    const values = step(close);
    for (const key of ['emaFast', 'emaSlow', 'rsi']) {
      const value = values[key];
      data[key].push(value == null ? { time } : { time, value });
    }
  }
  return { data, index };
}
