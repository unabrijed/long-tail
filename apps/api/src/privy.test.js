import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import test from 'node:test';
import { SignJWT } from 'jose';
import { workspace } from '../test/workspace.js';

test('Privy sessions require an app-bound access token and preserve a private, stable identity', {
  skip: !process.env.TEST_DATABASE_URL,
}, async (t) => {
  const { call, db, request, session, signup } = await workspace(t);
  const { migrate, transaction } = await import('./store.js');
  const { privyAccount } = await import('./privy.js');
  const path = 'account/privy';
  const appId = 'c' + '1'.repeat(24);
  const other = 'c' + '2'.repeat(24);
  delete process.env.PRIVY_APP_ID;
  delete process.env.PRIVY_EMAIL_APP_ID;
  await request(path, { body: {} }, 503);
  process.env.PRIVY_EMAIL_APP_ID = appId;
  const anon = await request('account');
  assert.equal(anon.emailAppId, appId);
  assert.equal(anon.privyAppId, null);
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const kid = randomUUID();
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(String(url), 'https://auth.privy.io/api/v1/apps/' + appId + '/jwks.json');
    return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), alg: 'ES256', kid, use: 'sig' }] });
  });
  const sub = 'did:privy:' + randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const sign = (claims = {}, key = privateKey) =>
    new SignJWT({ sub, aud: appId, iss: 'privy.io', sid: randomUUID(), iat: now, exp: now + 600, ...claims })
      .setProtectedHeader({ alg: 'ES256', kid })
      .sign(key);
  const options = (token, extra = {}) => ({
    // A browser cannot select another account, even by supplying a real handle.
    body: { handle: 'existing_user', email: 'existing@example.invalid', sub },
    headers: { authorization: 'Bearer ' + token, ...extra },
  });
  const first = await signup('existing_user');
  const token = await sign();
  await request(path, options(token, { origin: 'https://other.invalid' }), 403);
  await request(path, { body: { email: 'existing@example.invalid', sub } }, 401);
  await request(path, options(process.env.API_TOKEN), 401);
  await request(path, options(token, { cookie: first.cookie }), 409);
  for (const claims of [
    { aud: other }, { iss: 'another.issuer' }, { exp: now - 1 }, { sub: 'existing_user' },
    { sid: undefined }, { linked_accounts: [] }, { iat: now + 120 },
  ]) await request(path, options(await sign(claims)), 401);
  const wrongKey = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  await request(path, options(await sign({}, wrongKey)), 401);
  assert.equal((await db.query('SELECT count(*) FROM accounts')).rows[0].count, '1');

  const [a, b] = await Promise.all([call(path, options(token)), call(path, options(await sign()))]);
  for (const res of [a,b]) {
    assert.equal(res.statusCode, 200);
    assert.match(res.headers['set-cookie'], /HttpOnly; SameSite=Strict; Secure/);
    assert.ok(!res.body.includes('did:privy:') && !res.body.includes('@') && !res.body.includes(token));
    assert.equal(res.json().account.emailLogin, true);
  }
  const user = session(a);
  assert.match(user.handle, /^trader_[0-9a-f]{10}$/);
  assert.equal(session(b).handle, user.handle);
  const { rows: [record] } = await db.query(
    'SELECT privy_subject_hash, wallet_address, password_hash FROM accounts WHERE handle=$1', [user.handle],
  );
  assert.match(record.privy_subject_hash, /^[0-9a-f]{64}$/);
  assert.equal(record.wallet_address, null);
  assert.equal(record.password_hash, null);
  assert.equal((await request('account', { user })).account.emailLogin, true);
  await request('swap/market', { user }, 503);
  await request('account/profile', { user, body: { displayName: 'Lucid', bio: 'Test' } });
  await request('account/logout', { user, body: {} });
  assert.equal((await request('account', { user })).account, null);
  const again = await request(path, options(await sign()));
  assert.equal(again.account.displayName, 'Lucid');
  assert.equal(again.account.handle, user.handle);
  assert.equal((await request('account', { user: first })).account.handle, first.handle);

  const imported = 'did:privy:' + randomUUID();
  await assert.rejects(transaction((c) => privyAccount(c, appId, imported, first.handle)), { statusCode: 409 });
  await transaction((c) => privyAccount(c, appId, imported, 'reserved_user'));
  assert.equal((await request(path, options(await sign({ sub: imported })))).account.handle, 'reserved_user');
  await migrate();
  assert.equal((await db.query('SELECT count(*) FROM accounts')).rows[0].count, '3');
});
