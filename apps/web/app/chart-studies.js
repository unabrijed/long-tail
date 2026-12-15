import { periods } from '@tailsmith/core';

export async function loadStudy(entry) {
  const [{ loadIndicator }, { IndicatorRenderer }] = await Promise.all([
    import('lightweight-charts-indicators/loader'),
    import('lightweight-charts-indicators/render'),
  ]);
  const { calculate } = await loadIndicator(entry.id);
  return { entry, inputs: entry.defaultInputs, calculate, IndicatorRenderer };
}

export function studyLabel({ entry, inputs }) {
  const params = entry.inputConfig
    .filter(
      ({ type, id, defval }) =>
        type === 'int' || type === 'float' || id === 'anchor' || inputs[id] !== defval,
    )
    .map(({ id }) => inputs[id]);
  return [entry.shortName, ...params].join(' ');
}

export function calculateStudies(studies, candles, interval) {
  const context = {
    timeframe: String(periods[interval] / 60),
    timezone: 'UTC',
    symbolType: 'crypto',
    currency: 'USD',
    lastBarConfirmed: true,
  };
  let pane = 2; // Price, strategy RSI and simulated equity always own the first three slots.
  return studies.map((study) => {
    const { entry, inputs, calculate } = study;
    let result;
    try {
      result = calculate(candles, inputs, context);
    } catch {
      // Keep the price chart and settings available if a formula rejects its inputs.
      return { study, pane: 0, plots: [], error: 'Check inputs' };
    }
    const plots = entry.plotConfig.filter(
      (plot) =>
        plot.display !== 'none' &&
        (!plot.visible || inputs[plot.visible]) &&
        result.plots[plot.id]?.some((point) => Number.isFinite(point.value)),
    );
    return { study, result, plots, pane: entry.overlay ? 0 : ++pane };
  });
}
