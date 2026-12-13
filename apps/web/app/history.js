import { apiBase } from './api-url';
import { getMarket } from './pool-picker';

export const historyLabel = (value) =>
  value === 'recent' ? 'Recent' : value.includes('..') ? value.replace('..', ' – ') : value.toUpperCase();

export async function loadHistory(pool, history, signal, progress) {
  const path = '/v1/candles?' + new URLSearchParams({ pool, history });
  function checked(data) {
    if (
      data.history !== history ||
      data.pool !== pool ||
      data.timeframe !== '5m' ||
      !Array.isArray(data.candles)
    )
      throw Error('The server returned a different market or period. Please retry.');
    return data;
  }
  if (history === 'recent') return checked(await getMarket(path, signal));
  const response = await fetch(apiBase + path, {
    credentials: 'omit',
    headers: { Accept: 'application/x-ndjson' },
    signal,
  });
  if (response.headers.get('content-type')?.includes('application/json')) {
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Market data unavailable');
    return checked(data);
  }
  if (!response.ok || !response.headers.get('content-type')?.includes('application/x-ndjson'))
    throw Error('Market service unavailable. Please retry.');

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (buffer + value).split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const data = JSON.parse(line);
        if (data.error) throw Error(data.error);
        if (data.candles) return checked(data);
        progress(data);
      }
    }
    throw Error('History was interrupted. Please retry.');
  } finally {
    reader.releaseLock();
  }
}
