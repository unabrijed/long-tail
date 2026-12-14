import { randomBytes } from 'node:crypto';
import {
  checkOrigin,
  checkPassword,
  fail,
  matches,
  passwordHash,
  readHandle,
  requireAccount,
  sessionHash,
  setCookie,
  throttle,
} from './accounts.js';
import { hash } from './auth.js';
import { db, transaction } from './store.js';

export async function confirmPassword(req) {
  const owner = req.identity.owner;
  const { current } = req.body || {};
  checkPassword(current);
  await throttle('password:' + owner, 10);
  const {
    rows: [user],
  } = await db.query('SELECT password_hash FROM accounts WHERE id=$1', [owner]);
  if (!(await matches(current, user?.password_hash))) fail(400, 'Incorrect current password.');
  return user.password_hash;
}

// Serialize changes to the login methods with a concurrent password reset.
export async function lockAccount(client, req, expectedPassword) {
  const owner = req.identity.owner;
  const {
    rows: [user],
  } = await client.query('SELECT id,password_hash,wallet_address FROM accounts WHERE id=$1 FOR UPDATE', [
    owner,
  ]);
  if (!user || (expectedPassword !== undefined && user.password_hash !== expectedPassword))
    fail(401, 'Please sign in again.');
  const { rowCount } = await client.query(
    'SELECT 1 FROM sessions WHERE account_id=$1 AND hash=$2 AND expires_at>now()',
    [owner, sessionHash(req)],
  );
  if (!rowCount) fail(401, 'Please sign in again.');
  return user;
}

export async function generateBackup(client, owner) {
  const secret = randomBytes(20).toString('hex');
  await client.query('UPDATE accounts SET backup_hash=$2 WHERE id=$1', [owner, hash(secret)]);
  return { code: secret.toUpperCase().match(/.{5}/g).join('-') };
}

async function recover(req, reply) {
  checkOrigin(req);
  if (!db || req.headers.authorization !== undefined) fail(403, 'Open Bonsai to recover your account.');
  const handle = readHandle(req.body);
  const { code, password } = req.body;
  checkPassword(password);
  await throttle('recovery-ip:' + req.ip, 20);
  await throttle('recovery-account:' + handle, 8);
  const secret =
    typeof code === 'string' && code.length <= 100 ? code.toLowerCase().replace(/[-\s]/g, '') : '';
  if (!/^[a-f0-9]{40}$/.test(secret)) fail(400, 'Enter the 40-character backup code.');
  // Hash first for the same cost whether or not the account exists. A conditional
  // update consumes the code exactly once even when two resets race.
  const digest = await passwordHash(password);
  await transaction(async (client) => {
    const {
      rows: [user],
    } = await client.query(
      'UPDATE accounts SET password_hash=$1,backup_hash=NULL,wallet_address=NULL WHERE handle=$2 AND backup_hash=$3 RETURNING id',
      [digest, handle, hash(secret)],
    );
    if (!user) fail(400, 'Incorrect handle or backup code.');
    await client.query('DELETE FROM sessions WHERE account_id=$1', [user.id]);
    await client.query('DELETE FROM wallet_challenges WHERE account_id=$1', [user.id]);
    await client.query('UPDATE agent_tokens SET revoked_at=now() WHERE owner=$1 AND revoked_at IS NULL', [
      user.id,
    ]);
    await client.query('DELETE FROM auth_attempts WHERE bucket=$1', [hash('login:' + handle)]);
  });
  setCookie(reply, '');
  return { changed: true };
}

export function registerRecovery(app) {
  const privateRoute = { preHandler: requireAccount };
  app.get('/v1/account/security', privateRoute, async (req) => {
    const {
      rows: [row],
    } = await db.query(
      'SELECT wallet_address AS wallet, password_hash IS NOT NULL AS "hasPassword", backup_hash IS NOT NULL AS "hasBackup" FROM accounts WHERE id=$1',
      [req.identity.owner],
    );
    return row;
  });
  app.post('/v1/account/backup', privateRoute, async (req) => {
    const digest = await confirmPassword(req);
    return transaction(async (client) => {
      const user = await lockAccount(client, req, digest);
      return generateBackup(client, user.id);
    });
  });
  app.post('/v1/account/recover', recover);
  // A wallet-only account must first recover to a password. Never remove
  // the only working login method or let a stale tab remove another wallet.
  app.delete('/v1/account/wallet', privateRoute, async (req) => {
    const digest = await confirmPassword(req);
    return transaction(async (client) => {
      const user = await lockAccount(client, req, digest);
      if (!user.wallet_address || req.body.address !== user.wallet_address)
        fail(409, 'The linked wallet changed. Refresh your profile.');
      await client.query('UPDATE accounts SET wallet_address=NULL WHERE id=$1', [user.id]);
      await client.query('DELETE FROM wallet_challenges WHERE account_id=$1', [user.id]);
      await client.query('DELETE FROM sessions WHERE account_id=$1 AND hash<>$2', [
        user.id,
        sessionHash(req),
      ]);
      return { unlinked: true };
    });
  });
}
