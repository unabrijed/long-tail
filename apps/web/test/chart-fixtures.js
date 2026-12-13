import { historyWindow } from '@tailsmith/core';

const end = Date.parse('2025-11-12T00:00:00Z') / 1000;
export const tinyPool = {
  address: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
  name: '🦊TheLastSolanaFox / USDC',
  dex: 'Meteora Dynamic AMM',
  volume24hUsd: 0,
  liquidityUsd: null,
};

export function series(history, scale = 1) {
  const { from, to } = historyWindow(history, end);
  return Array.from({ length: from == null ? 999 : (to - from) / 300 }, (_, i) => {
    const time = (from ?? to - 999 * 300) + i * 300;
    const price = (50 + Math.sin(i / 12)) * scale;
    return [time, price, price + scale, price - scale, price + 0.1 * scale, 100 + (i % 30)];
  });
}
