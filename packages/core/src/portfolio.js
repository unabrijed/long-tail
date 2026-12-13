// Each forward bot has a separate simulated balance. Keep the last observed mark
// when a bot is paused or stopped and leave missing valuations unknown.
export function portfolio(bots) {
  const positions = bots.map(({ id, name, pool, status, state }) => {
    const { cash, capital, quantity, cost, realizedPnl, markPrice, lastCandle } = state;
    const value =
      quantity === 0 ? 0 : Number.isFinite(markPrice) && markPrice > 0 ? quantity * markPrice : null;
    return {
      id,
      name,
      pool,
      status,
      cash,
      capital,
      quantity,
      markPrice,
      lastCandle,
      realizedPnl,
      value,
      openPnl: value == null ? null : value - cost,
      equity: value == null ? null : cash + value,
    };
  });
  const sum = (key) =>
    positions.some((p) => p[key] == null) ? null : positions.reduce((n, p) => n + p[key], 0);
  const equity = sum('equity');
  const capital = sum('capital');
  return {
    positions,
    capital,
    equity,
    cash: sum('cash'),
    netPnl: equity == null ? null : equity - capital,
    openPnl: sum('openPnl'),
    realizedPnl: sum('realizedPnl'),
    running: positions.filter((p) => p.status === 'running').length,
  };
}
