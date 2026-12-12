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
    return Response.json({ data: { attributes: { ohlcv_list: [[Date.now() / 1000], [600], [300]] } } });
  });
  await poolsFor(address);
  assert.deepEqual((await candlesFor(address)).candles, [[300], [600]]);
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
    ['F', 'G', 'E']
  );
  assert.deepEqual(
    result.pools.map((p) => p.token.mint),
    [listed.attributes.address, listed.attributes.address, other.attributes.address]
  );
  assert.deepEqual(await poolsFor('JuP'), result);
  assert.equal(fetch.mock.callCount(), 1);
});

test('name searches still show related pools without enabling a ticker shortcut', async (t) => {
  mockMarket(t, () =>
    Response.json({
      data: [{ id: 'solana_' + address, attributes: { address, name: 'SOL / USDC' } }],
    })
  );
  const result = await poolsFor('solana');
  assert.equal(result.ticker, undefined);
  assert.equal(result.pools[0].address, address);
});
