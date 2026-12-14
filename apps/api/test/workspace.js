import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedDatabase } from './database.js';

export async function workspace(t) {
  const database = await isolatedDatabase(process.env.TEST_DATABASE_URL);
  const origin = 'https://test.bonsai.invalid';
  process.env.DATABASE_URL = database.url;
  process.env.WEB_ORIGIN = origin;
  process.env.COINGECKO_API_KEY = 'fixture';
  process.env.API_TOKEN = randomUUID();
  await import('./mock-market.js');
  const { db, migrate } = await import('../src/store.js');
  const { app } = await import('../src/app.js');
  app.log.level = 'silent';
  t.after(async () => {
    await app.close();
    await db.end();
    await database.close();
  });
  await migrate();
  const ip = randomUUID();
  async function call(path, { user, body, headers, method = body ? 'POST' : 'GET' } = {}) {
    return app.inject({
      url: '/v1/' + path,
      method,
      remoteAddress: ip,
      payload: body,
      headers: { origin, ...(user && { cookie: user.cookie, 'x-bonsai-user': user.handle }), ...headers },
    });
  }
  async function request(path, options, status = 200) {
    const res = await call(path, options);
    assert.equal(
      res.statusCode,
      status,
      path + ' returned ' + res.statusCode + (res.statusCode >= 400 ? ' ' + res.body : ''),
    );
    return res.json();
  }
  const session = (res) => ({
    cookie: res.headers['set-cookie'].split(';')[0],
    handle: res.json().account.handle,
  });
  async function signup(handle) {
    const password = randomUUID();
    const res = await call('account/signup', { body: { handle, password } });
    assert.equal(res.statusCode, 201);
    return { ...session(res), password };
  }
  const post = (user, path, body = {}, status = 200) => request(path, { user, body }, status);
  return { db, origin, call, request, post, signup, session };
}
