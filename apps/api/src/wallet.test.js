import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { ed25519 } from '@noble/curves/ed25519.js';
import bs58 from 'bs58';
import { workspace } from '../test/workspace.js';

test(
  'session-bound wallet login and private backup codes',
  { skip: !process.env.TEST_DATABASE_URL, timeout: 30000 },
  async (t) => {
    const { db, origin, call, post, request, signup, session } = await workspace(t);
    const pair = ed25519.keygen(),
      address = bs58.encode(pair.publicKey);
    const wrong = ed25519.keygen();
    const alice = await signup('alice');
    const bob = await signup('bob');
    const challenge = (action, user, handle) => post(user, 'wallet/challenge', { address, action, handle });
    function proof({ nonce, message }, key = pair) {
      return {
        nonce,
        signature: Buffer.from(ed25519.sign(Buffer.from(message), key.secretKey)).toString('base64'),
      };
    }
    const verify = (user, body, status = 200) => post(user, 'wallet/verify', body, status);
    await t.test('login requires proof of the precise message on the correct origin', async () => {
      const body = { address, action: 'login' };
      await request('wallet/challenge', { body, headers: { origin: 'https://wrong.invalid' } }, 403);
      await request(
        'wallet/challenge',
        { body, headers: { authorization: 'Bearer ' + process.env.API_TOKEN } },
        403,
      );
      await post(
        null,
        'wallet/challenge',
        { action: 'login', address: bs58.encode(new Uint8Array(32)) },
        400,
      );
      const signed = await challenge('login');
      assert.match(signed.message, /^test\.bonsai\.invalid wants you to sign in with your Solana account:/);
      assert.ok(signed.message.includes('URI: ' + origin));
      await verify(null, proof(signed, wrong), 401);
      await verify(null, proof(signed), 401);
      const expired = await challenge('login');
      await db.query("UPDATE wallet_challenges SET expires_at=now()-interval '1 second' WHERE nonce=$1", [
        expired.nonce,
      ]);
      await verify(null, proof(expired), 401);
      await verify(null, proof(await challenge('login')), 404);
    });
    await t.test('linking needs both factors and cannot be transferred to a different user', async () => {
      await verify(bob, { ...proof(await challenge('link', alice)), current: bob.password }, 409);
      await verify(alice, { ...proof(await challenge('link', alice)), current: randomUUID() }, 400);
      await verify(alice, { ...proof(await challenge('link', alice)), current: alice.password });
      await verify(bob, { ...proof(await challenge('link', bob)), current: bob.password }, 409);
      assert.deepEqual(await request('account/security', { user: alice }), {
        wallet: address,
        hasPassword: true,
        hasBackup: false,
      });
      const receipt = proof(await challenge('login'));
      const results = await Promise.all([1, 2].map(() => call('wallet/verify', { body: receipt })));
      assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 401]);
      const viaWallet = session(results.find((r) => r.statusCode === 200));
      assert.equal(viaWallet.handle, 'alice');
      await request('account/wallet', {
        method: 'DELETE',
        user: alice,
        body: { address, current: alice.password },
      });
      await request('account/security', { user: viaWallet }, 401);
      await verify(null, proof(await challenge('login')), 404);
    });
    let walletUser;
    await t.test(
      'a wallet can create an account without a password and replace a code with a fresh signature',
      async () => {
        const res = await call('wallet/verify', { body: proof(await challenge('signup', null, 'cedar')) });
        assert.equal(res.statusCode, 201);
        walletUser = session(res);
        assert.equal(walletUser.handle, 'cedar');
        assert.equal((await request('account/security', { user: walletUser })).hasPassword, false);
        await post(null, 'account/login', { handle: 'cedar', password: randomUUID() }, 401);
        await post(walletUser, 'account/backup', { current: randomUUID() }, 400);
        await verify(null, proof(await challenge('signup', null, 'cedar_copy')), 409);
        await verify(null, proof(await challenge('login')));
      },
    );
    await t.test(
      'codes are private, single use and revoke sessions, login wallets and outstanding agent access',
      async () => {
        const first = await verify(walletUser, proof(await challenge('backup', walletUser)));
        const next = await verify(walletUser, proof(await challenge('backup', walletUser)));
        const { token } = await post(walletUser, 'tokens', { name: 'Read only', scopes: ['read'] });
        const password = randomUUID();
        const {
          rows: [record],
        } = await db.query("SELECT * FROM accounts WHERE handle='cedar'");
        assert.equal(record.backup_hash.length, 64);
        assert.ok(!JSON.stringify(record).includes(next.code));
        const body = { handle: 'cedar', password, code: next.code };
        await post(null, 'account/recover', { ...body, code: first.code }, 400);
        await request('account/recover', { body, headers: { origin: 'https://wrong.invalid' } }, 403);
        const outcomes = await Promise.all([1, 2].map(() => call('account/recover', { body })));
        assert.deepEqual(outcomes.map((r) => r.statusCode).sort(), [200, 400]);
        await request('account/security', { user: walletUser }, 401);
        await request('agent/context', { headers: { authorization: 'Bearer ' + token } }, 401);
        await verify(null, proof(await challenge('login')), 404);
        await post(null, 'account/recover', body, 400);
        const login = await call('account/login', { body: { handle: 'cedar', password } });
        assert.equal(login.statusCode, 200);
        const user = session(login);
        assert.deepEqual(await request('account/security', { user }), {
          wallet: null,
          hasPassword: true,
          hasBackup: false,
        });
        const replacement = await post(user, 'account/backup', { current: password });
        await post(user, 'account/password', { current: password, password: randomUUID() });
        await post(null, 'account/recover', { ...body, code: replacement.code }, 400);
      },
    );
  },
);
