// Loaded only by the isolated API process in postgres.test.js.
const original = globalThis.fetch;
globalThis.fetch = async (resource, options) => {
  const url = new URL(resource);
  if (url.hostname !== 'pro-api.coingecko.com') return original(resource, options);
  const end = Number(url.searchParams.get('before_timestamp')) + 1;
  const rows = Array.from({ length: 1000 }, (_, i) => {
    const time = end - (i + 1) * 300;
    const price = 20 + Math.sin(time / 12000);
    return [time, price, price + 1, price - 1, price, 30];
  });
  return Response.json({ data: { attributes: { ohlcv_list: rows } } });
};
