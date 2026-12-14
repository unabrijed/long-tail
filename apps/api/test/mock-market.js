// Test-only preload for the isolated API, worker and browser integration tests.
import { defaultMarket } from '@tailsmith/core';
const original = globalThis.fetch;
globalThis.fetch = async (resource, options) => {
  if (
    process.env.BONSAI_TEST_JWK &&
    String(resource?.url || resource) ===
      'https://auth.privy.io/api/v1/apps/' + process.env.PRIVY_EMAIL_APP_ID + '/jwks.json'
  )
    return Response.json({ keys: [JSON.parse(process.env.BONSAI_TEST_JWK)] });
  if (!String(resource?.url || resource).startsWith('https://pro-api.coingecko.com/'))
    return original(resource, options);
  const url = new URL(resource?.url || resource);
  if (url.hostname !== 'pro-api.coingecko.com') return original(resource, options);
  if (url.pathname.endsWith('/pools/' + defaultMarket.address)) {
    const tokens = [
      { symbol: 'SOL', address: 'So11111111111111111111111111111111111111112', decimals: 9 },
      { symbol: 'USDC', address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
    ];
    const included = tokens.map((attributes) => ({
      id: 'solana_' + attributes.address,
      type: 'token',
      attributes,
    }));
    return Response.json({
      data: {
        id: 'solana_' + defaultMarket.address,
        attributes: defaultMarket,
        relationships: { base_token: { data: included[0] }, quote_token: { data: included[1] } },
      },
      included,
    });
  }
  if (!url.pathname.includes('/ohlcv/')) {
    return Response.json({
      data: [
        {
          id: 'solana_' + defaultMarket.address,
          attributes: defaultMarket,
          relationships: { dex: { data: { id: defaultMarket.dex } } },
        },
      ],
    });
  }
  const end = url.searchParams.has('before_timestamp')
    ? Number(url.searchParams.get('before_timestamp')) + 1
    : Math.floor(Date.now() / 300000) * 300;
  const rows = Array.from({ length: 1000 }, (_, i) => {
    const time = end - (i + 1) * 300;
    const price = 20 + Math.sin(time / 12000);
    return [time, price, price + 1, price - 1, price, 30];
  });
  return Response.json({ data: { attributes: { ohlcv_list: rows } } });
};
