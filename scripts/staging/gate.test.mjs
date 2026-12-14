import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { test } from 'node:test';
import { reviewConfig, startGate } from './gate.mjs';

const host = 'review.up.railway.app';
const secret = randomBytes(32).toString('hex');
const values = { RAILWAY_PUBLIC_DOMAIN: host, PORT: '8080', BONSAI_REVIEW_KEY: secret };

test('review requires an isolated service and generated domain', () => {
  assert.equal(reviewConfig(values).origin, 'https://' + host);
  for (const extra of [
    { PORT: '0' },
    { PORT: '65536' },
    { RAILWAY_PUBLIC_DOMAIN: 'review.up.railway.app.invalid' },
    { BONSAI_REVIEW_KEY: '' },
    { DATABASE_URL: 'existing' },
    { API_TOKEN: 'existing' },
    { PRIVY_APP_SECRET: 'existing' },
  ])
    assert.throws(() => reviewConfig({ ...values, ...extra }), /clean Railway/);
});

test('review gate authenticates requests, hides the key and prevents indexing and caching', async (t) => {
  const stop = new AbortController();
  t.after(() => stop.abort());
  let hits = 0;
  const upstream = createServer((req, res) => {
    hits++;
    res.writeHead(200, {
      'Cache-Control': 'public',
      'X-Robots-Tag': 'index',
      'Set-Cookie': 'account=demo; Secure; HttpOnly',
    });
    res.end(JSON.stringify({ url: req.url, method: req.method, headers: req.headers }));
  }).listen({ port: 0, host: '127.0.0.1', signal: stop.signal });
  await once(upstream, 'listening');
  const gate = await startGate({ ...reviewConfig(values), port: 0 }, upstream.address().port, stop.signal);
  function check(headers, path = '/api/health') {
    return new Promise((resolve, reject) => {
      const q = request(
        {
          hostname: '127.0.0.1',
          port: gate.address().port,
          path,
          method: 'POST',
          headers: { host, ...headers },
        },
        async (res) => {
          let data = '';
          for await (const chunk of res) data += chunk;
          resolve({ status: res.statusCode, headers: res.headers, data });
        },
      );
      q.on('error', reject);
      q.end();
    });
  }
  const auth = { 'x-bonsai-stage': secret };
  for (const response of await Promise.all([
    check({}),
    check({ 'x-bonsai-stage': randomBytes(32).toString('hex') }),
    check({ ...auth, host: 'another.up.railway.app' }),
    check(auth, '//other.host'),
  ])) {
    assert.equal(response.status, 404);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal(response.data, '');
  }
  assert.equal(hits, 0);
  const response = await check({ ...auth, cookie: 'account=demo' }, '/api/v1/candles?history=7d');
  assert.equal(response.status, 200);
  assert.equal(hits, 1);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.match(response.headers['x-robots-tag'], /noindex/);
  assert.match(response.headers['set-cookie'][0], /Secure; HttpOnly/);
  const body = JSON.parse(response.data);
  assert.equal(body.headers['x-bonsai-stage'], undefined);
  assert.equal(body.headers.cookie, 'account=demo');
  assert.equal(body.method, 'POST');
  assert.equal(body.url, '/api/v1/candles?history=7d');
});
