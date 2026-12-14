import { randomBytes, randomUUID } from 'node:crypto';
import { ed25519 } from '@noble/curves/ed25519.js';
import bs58 from 'bs58';
import { db, transaction } from './store.js';
import {
  checkOrigin,
  fail,
  newSession,
  profile,
  readHandle,
  requireAccount,
  sessionIdentity,
  setCookie,
  throttle,
} from './accounts.js';
import { confirmPassword, generateBackup, lockAccount } from './recovery.js';

function publicKey(address) {
  try {
    if (typeof address === 'string' && address.length >= 32 && address.length <= 44) {
      const key = bs58.decode(address);
      if (key.length === 32 && bs58.encode(key) === address) {
        const point = ed25519.Point.fromBytes(key, false);
        if (!point.isSmallOrder() && point.isTorsionFree()) return key;
      }
    }
  } catch {}
  fail(400, 'Connect a valid Solana wallet.');
}

function walletOnly(req) {
  checkOrigin(req);
  if (!db) fail(503, 'Wallet sign-in needs a workspace database.');
  if (req.headers.authorization !== undefined) fail(403, 'Use a browser session for wallet sign-in.');
}

async function challenge(req) {
  walletOnly(req);
  const { action, address } = req.body || {};
  publicKey(address);
  if (!['login', 'signup', 'link', 'backup'].includes(action)) fail(400, 'Choose a wallet action.');
  let owner = null,
    handle = null;
  if (action === 'link' || action === 'backup') {
    await requireAccount(req);
    owner = req.identity.owner;
    handle = req.identity.account.handle;
  } else {
    if (await sessionIdentity(req)) fail(409, 'Sign out before switching accounts.');
    if (action === 'signup') handle = readHandle(req.body);
  }
  await throttle('wallet-requests:' + req.ip, 40);
  const statements = {
    login: 'Sign in to Bonsai.',
    signup: 'Create the Bonsai account @' + handle + '.',
    link: 'Link this wallet to @' + handle + ' for sign-in to Bonsai.',
    backup: 'Replace the backup code for @' + handle + ' on Bonsai.',
  };
  const origin = req.headers.origin;
  const nonce = randomBytes(24).toString('hex');
  const issued = new Date();
  const expires = new Date(+issued + 5 * 60 * 1000);
  const message = [
    new URL(origin).host + ' wants you to sign in with your Solana account:',
    address,
    '',
    statements[action] + ' This message cannot authorize a transaction.',
    '',
    'URI: ' + origin,
    'Version: 1',
    'Chain ID: mainnet',
    'Nonce: ' + nonce,
    'Issued At: ' + issued.toISOString(),
    'Expiration Time: ' + expires.toISOString(),
  ].join('\n');
  await db.query('DELETE FROM wallet_challenges WHERE expires_at<=now()');
  await db.query(
    'INSERT INTO wallet_challenges(nonce,address,origin,action,account_id,handle,message,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [nonce, address, origin, action, owner, handle, message, expires],
  );
  return { nonce, message };
}

async function verify(req, reply) {
  walletOnly(req);
  const { nonce, signature } = req.body || {};
  if (
    typeof nonce !== 'string' ||
    !/^[a-f0-9]{48}$/.test(nonce) ||
    typeof signature !== 'string' ||
    !/^[A-Za-z0-9+/]{86}==$/.test(signature)
  )
    fail(400, 'Invalid wallet response.');
  await throttle('wallet-verify:' + req.ip, 40);
  // Only the exact message we issued can be redeemed. One attempt per nonce.
  const {
    rows: [entry],
  } = await db.query(
    'DELETE FROM wallet_challenges WHERE nonce=$1 AND origin=$2 AND expires_at>now() RETURNING *',
    [nonce, req.headers.origin],
  );
  if (!entry) fail(401, 'This request expired or was already used. Try again.');
  const { action, address, account_id: owner, handle, message } = entry;
  if (
    !ed25519.verify(Buffer.from(signature, 'base64'), Buffer.from(message), publicKey(address), {
      zip215: false,
    })
  )
    fail(401, 'The signature does not match this wallet.');
  if (owner) {
    await requireAccount(req);
    if (req.identity.owner !== owner) fail(409, 'Account changed. Refresh and try again.');
    const digest = action === 'link' ? await confirmPassword(req) : undefined;
    return transaction(async (client) => {
      const user = await lockAccount(client, req, digest);
      if (action === 'backup') {
        if (user.wallet_address !== address) fail(403, 'Use your linked wallet.');
        return generateBackup(client, owner);
      }
      if (user.wallet_address) fail(409, 'Unlink the current wallet before linking another.');
      try {
        await client.query('UPDATE accounts SET wallet_address=$1 WHERE id=$2', [address, owner]);
      } catch (e) {
        if (e.code === '23505') fail(409, 'This wallet already has an account. Sign in with it instead.');
        throw e;
      }
      return { linked: true };
    });
  }
  if (await sessionIdentity(req)) fail(409, 'Sign out before switching accounts.');
  const signup = action === 'signup';
  if (signup) await throttle('signup:' + req.ip, 8);
  const { account, secret } = await transaction(async (client) => {
    const {
      rows: [user],
    } = signup
      ? await client.query(
          'INSERT INTO accounts(id,handle,display_name,wallet_address) VALUES ($1,$2,$2,$3) ON CONFLICT DO NOTHING RETURNING id,handle,display_name,bio',
          [randomUUID(), handle, address],
        )
      : await client.query(
          'SELECT id,handle,display_name,bio FROM accounts WHERE wallet_address=$1 FOR UPDATE',
          [address],
        );
    if (!user) {
      if (signup) fail(409, 'That handle or wallet is already in use. Sign in or choose another handle.');
      fail(404, 'No account is linked to this wallet. Create an account or link it from your profile.');
    }
    return { account: profile(user), secret: await newSession(client, req, user.id) };
  });
  setCookie(reply, secret);
  return reply.code(signup ? 201 : 200).send({ account });
}

export function registerWallet(app) {
  app.post('/v1/wallet/challenge', challenge);
  app.post('/v1/wallet/verify', verify);
}
