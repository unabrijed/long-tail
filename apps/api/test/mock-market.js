// Test-only preload for the isolated API, worker and browser integration tests.
import { defaultMarket } from '@tailsmith/core';
const original = globalThis.fetch;
globalThis.fetch = async (resource, options) => {
  if (!String(resource?.url || resource).startsWith('https://pro-api.coingecko.com/'))
    return original(resource, options);
  const url = new URL(resource?.url || resource);
  if (url.hostname !== 'pro-api.coingecko.com') return original(resource, options);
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
