import { requireApi } from './api-url';
import { getMarket } from './pool-picker';

export const historyLabel = (value) =>
  value === 'recent' ? 'Recent' : value.includes('..') ? value.replace('..', ' – ') : value.toUpperCase();

export async function loadHistory(pool, history, signal, progress) {
  const path = '/v1/candles?' + new URLSearchParams({ pool, history });
  if (history === 'recent') return getMarket(path, signal);
  const response = await fetch(requireApi() + path, {
    headers: { Accept: 'application/x-ndjson' },
    signal,
  });
  if (response.headers.get('content-type')?.includes('application/json')) {
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Market data unavailable');
    if (data.history !== history) throw Error('This server does not support extended history yet.');
    return data;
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
        if (data.candles) return data;
        progress(data);
      }
    }
    throw Error('History was interrupted. Please retry.');
  } finally {
    reader.releaseLock();
  }
}
