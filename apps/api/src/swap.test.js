import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { workspace } from '../test/workspace.js';

test(
  'only public Privy IDs and session-authenticated swap metadata reach browsers',
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    const { signup, request } = await workspace(t);
    const { defaultMarket } = await import('@tailsmith/core');
    const user = await signup('solana_user');
    const path = 'swap/market?pool=' + defaultMarket.address;
    const secret = 'privy_app_secret_' + randomUUID();
    process.env.PRIVY_APP_ID = secret;
    process.env.PRIVY_APP_SECRET = secret;
    assert.equal((await request('account')).privyAppId, null);
    await request(path, { user }, 503);
    process.env.PRIVY_APP_ID = 'c' + '0'.repeat(24);
    const account = await request('account', { user });
    assert.equal(account.privyAppId, process.env.PRIVY_APP_ID);
    assert.ok(!JSON.stringify(account).includes(secret));
    await request(path, {}, 401);
    await request(path, { user, headers: { authorization: 'Bearer ' + process.env.API_TOKEN } }, 401);
    await request(path, { user, headers: { 'x-bonsai-user': 'other' } }, 409);
    const result = await request(path, { user });
    assert.equal(result.base.symbol, 'SOL');
    assert.equal(result.quote.symbol, 'USDC');
    assert.equal(result.pool, defaultMarket.address);
    assert.deepEqual(Object.keys(result).sort(), ['base', 'pool', 'quote']);
  },
);
