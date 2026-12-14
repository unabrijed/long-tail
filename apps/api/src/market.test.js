import test from 'node:test';
import assert from 'node:assert/strict';
import { poolsFor, candlesFor } from './market.js';

const address = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';

function mockMarket(t, handle) {
  const previous = process.env.COINGECKO_API_KEY;
  process.env.COINGECKO_API_KEY = 'test-key';
  t.after(() => {
    if (previous === undefined) delete process.env.COINGECKO_API_KEY;
    else process.env.COINGECKO_API_KEY = previous;
  });
  return t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers['x-cg-pro-api-key'], 'test-key');
    return handle(new URL(url));
  });
}

test('top pools use Solana, return pool addresses and distinguish missing liquidity from zero volume', async (t) => {
  const pool = {
    id: 'solana_' + address,
    attributes: { address, name: 'SOL / USDC', reserve_in_usd: null, volume_usd: { h24: '0' } },
    relationships: { dex: { data: { id: 'orca' } } },
  };
  const fetch = mockMarket(t, (url) => {
    assert.equal(url.pathname, '/api/v3/onchain/networks/solana/pools');
    assert.equal(url.searchParams.get('include'), 'dex');
    return Response.json({
      data: [
        pool,
        { ...pool, id: 'eth_' + address },
        { id: 'solana_bad', attributes: { address: 'bad', name: 'Invalid' } },
      ],
      included: [{ type: 'dex', id: 'orca', attributes: { name: 'Orca' } }],
    });
  });
  const result = await poolsFor();
  assert.deepEqual(result.pools, [
    { address, name: 'SOL / USDC', dex: 'Orca', liquidityUsd: null, volume24hUsd: 0 },
  ]);
  assert.deepEqual(await poolsFor('  '), result);
  assert.equal(fetch.mock.callCount(), 1);
});

test('search normalizes pairs, encodes input, shares simultaneous requests and supports empty results', async (t) => {
  const fetch = mockMarket(t, (url) => {
    assert.equal(url.pathname, '/api/v3/onchain/search/pools');
    assert.equal(url.searchParams.get('query'), 'SOL/USDC&network=eth');
    assert.deepEqual(url.searchParams.getAll('network'), ['solana']);
    return Response.json({ data: [] });
  });
  const [first, second] = await Promise.all([
    poolsFor(' SOL / USDC&network=eth '),
    poolsFor('SOL/USDC&network=eth'),
  ]);
  assert.deepEqual(first, { pools: [] });
  assert.deepEqual(second, first);
  assert.equal(fetch.mock.callCount(), 1);
});

test('rejects invalid searches and allows retry after a provider error', async (t) => {
  let count = 0;
  mockMarket(t, () => (++count === 1 ? new Response(null, { status: 429 }) : Response.json({ data: [] })));
  await assert.rejects(poolsFor('x'.repeat(101)), { statusCode: 400 });
  await assert.rejects(poolsFor(['A', 'B']), { statusCode: 400 });
  await assert.rejects(poolsFor('BONK'), /429/);
  assert.deepEqual(await poolsFor('BONK'), { pools: [] });
});

test('a pool address search preserves case and does not share cached data with candle requests', async (t) => {
  mockMarket(t, (url) => {
    if (url.pathname.endsWith('/search/pools')) {
      assert.equal(url.searchParams.get('query'), address);
      return Response.json({ data: [] });
    }
    assert.equal(url.pathname, '/api/v3/onchain/networks/solana/pools/' + address + '/ohlcv/minute');
    const ohlcv_list = [Math.floor(Date.now() / 300000) * 300, 600, 300].map((time) => [time, 1, 1, 1, 1, 0]);
    return Response.json({ data: { attributes: { ohlcv_list } } });
  });
  await poolsFor(address);
  assert.deepEqual(
    (await candlesFor(address)).candles.map((c) => c[0]),
    [300, 600],
  );
});

test('ticker queries share a cache key, match the base symbol exactly and distinguish separate mints', async (t) => {
  const token = (symbol, char, listed = false) => ({
    id: 'solana_' + char.repeat(44),
    type: 'token',
    attributes: {
      symbol,
      name: char,
      address: char.repeat(44),
      coingecko_coin_id: listed ? 'example' : null,
    },
  });
  const listed = token('$JuP', 'A', true);
  const other = token('JUP', 'B');
  const related = token('JupUSD', 'C', true);
  const pool = (base, quote, char) => ({
    id: 'solana_' + char.repeat(44),
    attributes: { address: char.repeat(44), name: base.attributes.symbol + ' / ' + quote.attributes.symbol },
    relationships: { base_token: { data: { id: base.id } }, quote_token: { data: { id: quote.id } } },
  });
  const fetch = mockMarket(t, (url) => {
    assert.equal(url.searchParams.get('query'), 'JUP');
    assert.equal(url.searchParams.get('include'), 'dex,base_token');
    return Response.json({
      data: [
        pool(related, listed, 'D'),
        pool(other, related, 'E'),
        pool(listed, related, 'F'),
        pool(listed, other, 'G'),
      ],
      included: [listed, other, related],
    });
  });
  const result = await poolsFor(' $jup ');
  assert.equal(result.ticker, 'JUP');
  assert.deepEqual(
    result.pools.map((p) => p.address[0]),
    ['F', 'G', 'E'],
  );
  assert.deepEqual(
    result.pools.map((p) => p.token.mint),
    [listed.attributes.address, listed.attributes.address, other.attributes.address],
  );
  assert.deepEqual(await poolsFor('JuP'), result);
  assert.equal(fetch.mock.callCount(), 1);
});

test('name searches still show related pools without enabling a ticker shortcut', async (t) => {
  mockMarket(t, () =>
    Response.json({
      data: [{ id: 'solana_' + address, attributes: { address, name: 'SOL / USDC' } }],
    }),
  );
  const result = await poolsFor('solana');
  assert.equal(result.ticker, undefined);
  assert.equal(result.pools[0].address, address);
});

test('historical pages share cache, remove overlaps, clip dates and report progress', async (t) => {
  const start = Date.parse('2024-06-01') / 1000;
  const end = start + 30 * 86400;
  const fetch = mockMarket(t, (url) => {
    const cursor = Number(url.searchParams.get('before_timestamp')) + 1;
    assert.equal(url.searchParams.get('limit'), '1000');
    assert.equal(url.searchParams.get('include_empty_intervals'), 'true');
    assert.equal(cursor, end - 999 * 300 * fetch.mock.callCount());
    const ohlcv_list = Array.from({ length: 1000 }, (_, i) => [cursor - i * 300, 10, 11, 9, 10, 0]);
    return Response.json({ data: { attributes: { ohlcv_list } } });
  });
  const progress = [];
  const history = '2024-06-01..2024-06-30';
  const results = await Promise.all([
    candlesFor(address, history, { onProgress: (p) => progress.push(p) }),
    candlesFor(address, history),
  ]);
  assert.deepEqual(results[0], results[1]);
  assert.equal(fetch.mock.callCount(), 9);
  assert.equal(results[0].candles.length, 8640);
  assert.equal(results[0].partial, false);
  assert.ok(results[0].candles.every(([time], i) => time === start + i * 300));
  assert.deepEqual(progress[0], { loaded: 999, total: 8640 });
  await candlesFor(address, history);
  assert.equal(fetch.mock.callCount(), 9);
});

test('reject invalid windows before fetching and stop paging when cancelled', async (t) => {
  const request = new AbortController();
  const fetch = mockMarket(t, (url) => {
    const end = Number(url.searchParams.get('before_timestamp')) + 1;
    const ohlcv_list = Array.from({ length: 1000 }, (_, i) => [end - (i + 1) * 300, 10, 11, 9, 10, 0]);
    return Response.json({ data: { attributes: { ohlcv_list } } });
  });
  await assert.rejects(candlesFor(address, '31d'), /30d/);
  await assert.rejects(
    candlesFor(address, '7d', {
      onProgress: () => request.abort(),
      signal: request.signal,
    }),
    { name: 'AbortError' },
  );
  assert.equal(fetch.mock.callCount(), 1);
});

test('short history for a young pool is returned without inventing earlier bars', async (t) => {
  const fetch = mockMarket(t, (url) => {
    const cursor = Number(url.searchParams.get('before_timestamp')) + 1;
    const ohlcv_list = [0, 1, 1, 2].map((i) => [cursor - i * 300, 1, 1, 1, 1, 0]);
    return Response.json({ data: { attributes: { ohlcv_list } } });
  });
  const data = await candlesFor('X'.repeat(43), '14d');
  assert.equal(data.partial, true);
  assert.equal(data.candles.length, 2);
  assert.equal(fetch.mock.callCount(), 1);
});

test('bad OHLCV data is rejected before caching and can be retried', async (t) => {
  let valid = false;
  mockMarket(t, () =>
    Response.json({
      data: { attributes: { ohlcv_list: [[300, 1, 1, 1, valid ? 1 : null, 1]] } },
    }),
  );
  const pool = 'T'.repeat(43);
  await assert.rejects(candlesFor(pool), /Invalid candle/);
  valid = true;
  assert.equal((await candlesFor(pool)).candles.length, 1);
});

test('the public comparison refuses partial data and hides upstream request details', async (t) => {
  const { runDemo } = await import('./backtest.js');
  let n = 0;
  const requests = mockMarket(t, (url) => {
    if (++n === 1) throw Error('sensitive upstream diagnostics');
    const end = Number(url.searchParams.get('before_timestamp')) + 1;
    const ohlcv_list = Array.from({ length: 100 }, (_, i) => [
      end - (i + 1) * 300 + (n === 2 ? 1 : 0),
      12,
      13,
      11,
      12,
      3,
    ]);
    return Response.json({ data: { attributes: { ohlcv_list } } });
  });
  assert.throws(() => runDemo('1h'), /Choose 5m or 15m/);
  assert.equal(requests.mock.callCount(), 0);
  await assert.rejects(runDemo('5m'), {
    statusCode: 503,
    message: 'CoinGecko data unavailable. Please retry.',
  });
  await assert.rejects(runDemo('5m'), { statusCode: 503, message: 'Invalid candle data from CoinGecko' });
  await assert.rejects(runDemo('5m'), /incomplete week/);
  await assert.rejects(runDemo('15m'), /incomplete week/);
});

test('swap pairs require an exact Solana pool, two distinct mints and validated decimals', async (t) => {
  const { swapPair } = await import('./market.js');
  const sol = 'So11111111111111111111111111111111111111112';
  const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const pool = (n) => address.slice(0, -1) + n;
  const fetch = mockMarket(t, (url) => {
    const id = url.pathname.split('/').at(-1);
    assert.ok(url.pathname.startsWith('/api/v3/onchain/networks/solana/pools/'));
    assert.equal(url.searchParams.get('include'), 'base_token,quote_token');
    const ref = (mint) => ({ id: 'solana_' + mint, type: 'token' });
    const attributes = [
      { address: sol, decimals: 9, symbol: 'SOL' },
      { address: usdc, decimals: 6, symbol: 'USDC' },
    ];
    const included = attributes.map((item) => ({ ...ref(item.address), attributes: item }));
    const data = {
      id: 'solana_' + id,
      attributes: { address: id },
      relationships: { base_token: { data: ref(sol) }, quote_token: { data: ref(usdc) } },
    };
    if (id === pool('1')) data.id = 'solana_' + address;
    if (id === pool('2')) data.relationships.base_token.data = ref(usdc);
    if (id === pool('3')) included[1].attributes.decimals = '6';
    if (id === pool('4')) included[0].attributes.address = usdc;
    if (id === pool('5')) included.pop();
    if (id === pool('6')) included.push(included[0]);
    if (id === pool('7')) included[0].attributes.symbol = 'SOL\u202eUSDC';
    return Response.json({ data, included });
  });
  await assert.rejects(swapPair('a'.repeat(32)), { statusCode: 400 });
  await assert.rejects(swapPair(['bad']), { statusCode: 400 });
  assert.equal(fetch.mock.callCount(), 0);
  for (const n of '123456') await assert.rejects(swapPair(pool(n)), { statusCode: 422 });
  assert.equal((await swapPair(pool('7'))).base.symbol, sol.slice(0, 5) + '…' + sol.slice(-5));
  const expected = {
    pool: address,
    base: { mint: sol, symbol: 'SOL', decimals: 9 },
    quote: { mint: usdc, symbol: 'USDC', decimals: 6 },
  };
  assert.deepEqual(await swapPair(address), expected);
  assert.deepEqual(await swapPair(address), expected);
  assert.equal(fetch.mock.callCount(), 8);
});
