import { test, expect } from 'playwright/test';
import { defaultMarket, demoHistory } from '@tailsmith/core';

test('the Next.js API serves the same isolated demo without workspace credentials', async ({ request }) => {
  const rpc = (path, method, params, headers = {}) =>
    request.post('/api' + path, {
      headers: { accept: 'application/json, text/event-stream', ...headers },
      data: { jsonrpc: '2.0', id: 1, method, params },
    });
  const demo = await rpc('/mcp/demo', 'tools/call', { name: 'get_context', arguments: {} });
  expect(demo.status()).toBe(200);
  expect(demo.headers()['x-robots-tag']).toContain('noindex');
  expect(demo.headers()['cache-control']).toContain('no-store');
  const { result } = await demo.json();
  const { target } = JSON.parse(result.content[0].text);
  expect(target).toMatchObject({ pool: defaultMarket.address, history: demoHistory });
  expect((await rpc('/mcp', 'tools/list', {})).status()).toBe(401);
  expect((await rpc('/mcp/demo', 'tools/list', {}, { origin: 'https://outside.example' })).status()).toBe(
    403,
  );
  expect((await request.get('/api/v1/bots')).status()).toBe(401);
  expect((await request.get('/api/v1/candles?pool=' + defaultMarket.address + '&history=31d')).status()).toBe(
    400,
  );
});
