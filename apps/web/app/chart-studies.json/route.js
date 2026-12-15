import { indicatorRegistry } from 'lightweight-charts-indicators';

export const dynamic = 'force-static';

// Only studies that work with a single OHLCV history and leave its time axis intact.
// Keep the full registry on the server. The browser loads each calculation on demand.
const ids = [
  'bb', 'macd', 'sma', 'ema', 'rsi', 'vwap', 'atr', 'supertrend', 'stoch', 'stoch-rsi',
  'adx', 'alma', 'aroon', 'aroon-oscillator', 'awesome-oscillator', 'bb-bandwidth',
  'bb-percent-b', 'bbtrend', 'bop', 'bull-bear-power', 'cci', 'chaikin-mf', 'chaikin-osc',
  'chande-kroll-stop', 'chande-mo', 'chandelier', 'choppiness', 'connors-rsi', 'coppock-curve',
  'dema', 'dmi', 'donchian', 'elder-force', 'envelope', 'fisher-transform', 'hma', 'kama',
  'keltner', 'klinger', 'lsma', 'ma-cross', 'mass-index', 'median', 'mfi', 'momentum',
  'obv', 'parabolic-sar', 'price-oscillator', 'pvt', 'roc', 'rvi', 'smi', 'smma', 'stdev',
  'tema', 'trix', 'tsi', 'ultimate-osc', 'volatility-stop', 'volume-osc', 'vortex', 'vwma',
  'williams-r', 'wma', 'woodies-cci',
];

export function GET() {
  const catalog = ids.map((id) => {
    const entry = indicatorRegistry.find((item) => item.id === id);
    const { name, shortName, overlay, plotConfig, hlineConfig, fillConfig, defaultInputs } = entry;
    const inputConfig = entry.inputConfig.filter((field) => field.display !== 'none' && field.id !== 'offset');
    // Corporate action anchors don't exist for these pools.
    if (id === 'vwap') inputConfig[0] = { ...inputConfig[0], options: ['Session', 'Week', 'Month'] };
    return { id, name, shortName, overlay, plotConfig, hlineConfig, fillConfig, defaultInputs, inputConfig };
  });
  return Response.json(catalog);
}
