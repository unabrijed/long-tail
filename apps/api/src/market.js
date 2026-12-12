const inflight = new Map();
const candleCache = new Map();
const poolCache = new Map();

export const validAddress = (value) =>
  typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);

async function marketData(path, cache, transform) {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error('CoinGecko Analyst key is not configured');
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < 30000) return hit.data;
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
  })();
  inflight.set(path, job);
  try {
    return await job;
  } finally {
    inflight.delete(path);
  }
}

export async function candlesFor(pool) {
  if (!validAddress(pool)) throw new Error('Invalid Solana pool address');
  const path =
    'networks/solana/pools/' +
    pool +
    '/ohlcv/minute?aggregate=5&limit=1000&currency=usd&include_empty_intervals=true';
  return marketData(path, candleCache, (d) => {
    const candles = d.data.attributes.ohlcv_list
      .filter((c) => c[0] + 300 <= Date.now() / 1000)
      .sort((a, b) => a[0] - b[0]);
    return { candles, pool, timeframe: '5m', source: 'CoinGecko API', fetchedAt: new Date().toISOString() };
  });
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
      included.filter((item) => item.type === 'dex').map((item) => [item.id, item.attributes.name])
    );
    const tokens = new Map(
      included.filter((item) => item.type === 'token').map((item) => [item.id, item.attributes])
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
