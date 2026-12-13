import { historyWindow } from '@tailsmith/core';
import { createHash } from 'node:crypto';

const inflight = new Map();
const candleCache = new Map();
const poolCache = new Map();

export const validAddress = (value) =>
  typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);

async function marketData(path, cache, transform, ttl = 30000) {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw Object.assign(Error('CoinGecko Analyst key is not configured'), { statusCode: 503 });
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  if (inflight.has(path)) return inflight.get(path);

  const job = (async () => {
    const response = await fetch('https://pro-api.coingecko.com/api/v3/onchain/' + path, {
      headers: { 'x-cg-pro-api-key': key },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('CoinGecko unavailable (' + response.status + ')');
    const data = transform(await response.json());
    if (cache.size >= 100) cache.delete(cache.keys().next().value);
    cache.set(path, { at: Date.now(), data });
    return data;
  })().catch((error) => {
    // A failed provider request is retryable. Do not return a misleading validation
    // error or upstream response bodies (which can contain request details).
    const message = /^(CoinGecko unavailable \(\d{3}\)|Invalid candle data from CoinGecko)$/.test(
      error?.message,
    )
      ? error.message
      : 'CoinGecko data unavailable. Please retry.';
    throw Object.assign(Error(message), { statusCode: 503 });
  });
  inflight.set(path, job);
  try {
    return await job;
  } finally {
    inflight.delete(path);
  }
}

function validCandle(row) {
  return (
    Array.isArray(row) &&
    row.length >= 6 &&
    Number.isSafeInteger(row[0]) &&
    row[0] % 300 === 0 &&
    row.slice(1, 5).every((price) => Number.isFinite(price) && price > 0) &&
    Number.isFinite(row[5]) &&
    row[5] >= 0
  );
}

export async function candlesFor(pool, history = 'recent', { onProgress, signal } = {}) {
  if (!validAddress(pool)) throw new Error('Invalid Solana pool address');
  const { from, to } = historyWindow(history);
  const path =
    'networks/solana/pools/' +
    pool +
    '/ohlcv/minute?aggregate=5&limit=1000&currency=usd&include_empty_intervals=true';
  const rows = new Map();
  let cursor = to,
    fetchedAt;
  // Pages can be shared across callers. Cancelling one reader stops its next
  // page without aborting an in-flight request used by other readers.
  for (let page = 0; from === null || cursor > from; page++) {
    signal?.throwIfAborted();
    if (page >= 10) throw Error('Could not load complete history. Please retry.');
    const url = from === null ? path : path + '&before_timestamp=' + (cursor - 1);
    const historical = cursor <= Date.now() / 1000 - 3600;
    const data = await marketData(
      url,
      candleCache,
      (d) => {
        const rows = d?.data?.attributes?.ohlcv_list;
        if (!Array.isArray(rows) || !rows.every(validCandle))
          throw Error('Invalid candle data from CoinGecko');
        return { rows, fetchedAt: new Date().toISOString() };
      },
      historical ? 3600000 : 30000,
    );
    signal?.throwIfAborted();
    fetchedAt ??= data.fetchedAt;
    let oldest = cursor;
    for (const candle of data.rows) {
      const time = candle[0];
      if (time + 300 > cursor || (from !== null && time < from)) continue;
      if (!rows.has(time)) rows.set(time, candle);
      oldest = Math.min(oldest, time);
    }
    if (from === null || oldest === cursor || data.rows.length < 1000 || oldest <= from) break;
    cursor = oldest;
    onProgress?.({ loaded: rows.size, total: (to - from) / 300 });
  }
  const candles = [...rows.values()].sort((a, b) => a[0] - b[0]);
  const partial = from !== null && candles.length < (to - from) / 300;
  const inputSha256 = createHash('sha256').update(JSON.stringify(candles)).digest('hex');
  return { candles, pool, history, partial, inputSha256, timeframe: '5m', source: 'CoinGecko API', fetchedAt };
}

function usd(value) {
  return value != null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
}

function normalizeSymbol(value) {
  return value.trim().replace(/^\$/, '').toUpperCase();
}

export async function poolsFor(query = '') {
  if (typeof query !== 'string' || query.length > 100) {
    throw Object.assign(new Error('Enter a single search of up to 100 characters'), { statusCode: 400 });
  }
  const raw = query.trim().replace(/\s*\/\s*/g, '/');
  const ticker = /^\$?[\w.\-]{1,31}$/.test(raw) && !validAddress(raw) ? normalizeSymbol(raw) : '';
  const term = ticker || raw.replace(/(^|\/)\$(?=\w)/g, '$1');
  const path = term
    ? 'search/pools?' +
      new URLSearchParams({ network: 'solana', query: term, include: ticker ? 'dex,base_token' : 'dex' })
    : 'networks/solana/pools?include=dex';

  return marketData(path, poolCache, ({ data, included = [] }) => {
    const exchanges = new Map(
      included.filter((item) => item.type === 'dex').map((item) => [item.id, item.attributes.name]),
    );
    const tokens = new Map(
      included.filter((item) => item.type === 'token').map((item) => [item.id, item.attributes]),
    );
    const pools = [];
    const matches = [];
    for (const item of data) {
      const a = item.attributes;
      if (!validAddress(a?.address) || item.id !== 'solana_' + a.address || !a.name) continue;
      const dex = item.relationships?.dex?.data?.id;
      const pool = {
        address: a.address,
        name: a.name,
        dex: exchanges.get(dex) || dex || 'Unknown DEX',
        liquidityUsd: usd(a.reserve_in_usd),
        volume24hUsd: usd(a.volume_usd?.h24),
      };
      pools.push(pool);
      // Candles describe the base token. A match on the quote alone would load a different asset.
      const base = tokens.get(item.relationships?.base_token?.data?.id);
      if (ticker && base?.symbol && normalizeSymbol(base.symbol) === ticker && validAddress(base.address)) {
        matches.push({
          ...pool,
          token: { name: base.name, mint: base.address, listed: !!base.coingecko_coin_id },
        });
      }
    }
    if (!matches.length) return { pools };
    // Keep CoinGecko's pool ranking within each group, even for identical symbols.
    matches.sort((a, b) => Number(b.token.listed) - Number(a.token.listed));
    return { pools: matches, ticker };
  });
}
