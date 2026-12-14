import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { db, transaction } from './store.js';
import { hash } from './auth.js';

const preview = process.env.VERCEL_ENV === 'preview';
export const origins = preview
  ? [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map((host) => 'https://' + host)
  : [process.env.WEB_ORIGIN || 'http://localhost:3000'];
const secure =
  !!process.env.VERCEL ||
  !origins.every((origin) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin));
const cookieName = secure ? '__Host-bonsai' : 'bonsai_local';
const sessionSeconds = 14 * 86400;
const derive = promisify(scrypt);
const sessionScopes = ['read', 'strategy:write', 'bots:control', 'tokens:manage'];
export const profile = ({ handle, display_name, bio, email_login }) => ({
  handle,
  displayName: display_name,
  bio,
  ...(email_login && { emailLogin: true }),
});
export const validHandle = (value) => typeof value === 'string' && /^[a-z][a-z0-9_]{2,23}$/.test(value);

export function fail(statusCode, message) {
  throw Object.assign(Error(message), { statusCode });
}

export function checkOrigin(req) {
  if (!origins.includes(req.headers.origin)) fail(403, 'Open Bonsai on the configured web origin.');
}

export function sessionHash(req) {
  const prefix = cookieName + '=';
  const secret = req.headers.cookie
    ?.split(/;\s*/)
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
  return secret && /^[0-9a-f]{64}$/.test(secret) ? hash(secret) : null;
}

export function setCookie(reply, secret) {
  const age = secret ? sessionSeconds : 0;
  reply.header(
    'Set-Cookie',
    cookieName +
      '=' +
      secret +
      '; Max-Age=' +
      age +
      '; Path=/; HttpOnly; SameSite=Strict' +
      (secure ? '; Secure' : ''),
  );
}

// Bearer credentials and browser sessions are disjoint. Never fall back to a
// browser's wider permissions if a client sent a bad or restricted bearer.
export async function sessionIdentity(req) {
  if (!db || req.headers.authorization !== undefined) return null;
  const digest = sessionHash(req);
  if (!digest) return null;
  const {
    rows: [row],
  } = await db.query(
    `SELECT a.id, a.handle, a.display_name, a.bio, a.privy_subject_hash IS NOT NULL AS email_login
     FROM accounts a JOIN sessions s ON s.account_id=a.id
     WHERE s.hash=$1 AND s.expires_at>now()`,
    [digest],
  );
  if (!row) return null;
  const writing = !['GET', 'HEAD'].includes(req.method);
  if (writing) checkOrigin(req);
  if (writing || req.headers['x-bonsai-user'] !== undefined) {
    // A second tab can replace the cookie while this tab is still showing another account.
    if (req.headers['x-bonsai-user'] !== row.handle) fail(409, 'Account changed. Refresh and try again.');
  }
  return { owner: row.id, scopes: sessionScopes, account: profile(row) };
}

export async function requireAccount(req) {
  req.identity = await sessionIdentity(req);
  if (!req.identity) fail(401, 'Sign in to your account to continue.');
}

export function readHandle(body) {
  const handle = typeof body?.handle === 'string' && body.handle.trim().toLowerCase();
  if (!validHandle(handle)) fail(400, 'Use 3–24 letters, digits or underscores. Start with a letter.');
  return handle;
}

export function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 15 || password.length > 128 || !password.trim())
    fail(400, 'Choose a password with 15–128 characters.');
}

export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password, salt, 64, { N: 2 ** 15, r: 8, p: 3, maxmem: 48 * 1024 * 1024 });
  return 'scrypt-v1$' + salt + '$' + key.toString('hex');
}

export async function matches(password, stored) {
  const actual = await passwordHash(password, stored?.split('$')[1]);
  return !!stored && timingSafeEqual(Buffer.from(actual), Buffer.from(stored));
}

// A shared, expiring budget applies even when requests hit different serverless instances.
export async function throttle(key, limit) {
  const {
    rows: [row],
  } = await db.query(
    `INSERT INTO auth_attempts AS t VALUES ($1,1,now()+interval '15 minutes')
     ON CONFLICT(bucket) DO UPDATE SET
       attempts=CASE WHEN t.expires_at<=now() THEN 1 ELSE t.attempts+1 END,
       expires_at=CASE WHEN t.expires_at<=now() THEN EXCLUDED.expires_at ELSE t.expires_at END
     RETURNING attempts`,
    [hash(key)],
  );
  if (row.attempts > limit) fail(429, 'Too many attempts. Try again in 15 minutes.');
}

export async function newSession(client, req, owner) {
  const secret = randomBytes(32).toString('hex');
  await client.query('DELETE FROM auth_attempts WHERE expires_at<=now()');
  await client.query('DELETE FROM sessions WHERE hash=$1 OR expires_at<=now()', [sessionHash(req)]);
  await client.query("INSERT INTO sessions VALUES ($1,$2,now()+$3 * interval '1 second')", [
    hash(secret),
    owner,
    sessionSeconds,
  ]);
  return secret;
}

async function signIn(req, reply, signup) {
  checkOrigin(req);
  if (!db) fail(503, 'Accounts need a configured workspace database.');
  const handle = readHandle(req.body);
  const { password } = req.body;
  checkPassword(password);
  await throttle('address:' + req.ip, 30);
  if (signup) await throttle('signup:' + req.ip, 8);
  else await throttle('login:' + handle, 12);
  let user;
  if (!signup) {
    const { rows } = await db.query('SELECT * FROM accounts WHERE handle=$1', [handle]);
    user = rows[0];
    if (!(await matches(password, user?.password_hash))) fail(401, 'Incorrect handle or password.');
  }
  const digest = signup && (await passwordHash(password));
  const secret = await transaction(async (client) => {
    if (signup) {
      const { rows } = await client.query(
        `INSERT INTO accounts(id,handle,display_name,password_hash) VALUES($1,$2,$2,$3)
         ON CONFLICT(handle) DO NOTHING RETURNING handle,id,display_name,bio`,
        [randomUUID(), handle, digest],
      );
      if (!rows.length) fail(409, 'That handle is already taken.');
      user = rows[0];
    } else {
      const { rowCount } = await client.query(
        'SELECT 1 FROM accounts WHERE id=$1 AND password_hash=$2 FOR UPDATE',
        [user.id, user.password_hash],
      );
      if (!rowCount) fail(401, 'Please sign in again.');
      await client.query('DELETE FROM auth_attempts WHERE bucket=$1', [hash('login:' + handle)]);
    }
    return newSession(client, req, user.id);
  });
  setCookie(reply, secret);
  return reply.code(signup ? 201 : 200).send({ account: profile(user) });
}

function publicId(id) {
  // Only the public application identifier belongs in the client.
  return id && /^c[a-z0-9]{24}$/.test(id) && id !== process.env.PRIVY_APP_SECRET ? id : null;
}

export const publicPrivyId = () => publicId(process.env.PRIVY_APP_ID);
// An email-only deployment does not opt in to wallet creation or real swaps.
export const emailAppId = () => publicId(process.env.PRIVY_EMAIL_APP_ID || process.env.PRIVY_APP_ID);

export function registerAccounts(app) {
  app.get('/v1/account', async (req) => {
    const identity = await sessionIdentity(req);
    return {
      account: identity?.account ?? null,
      available: !!db,
      privyAppId: publicPrivyId(),
      emailAppId: emailAppId(),
    };
  });
  app.post('/v1/account/signup', (req, reply) => signIn(req, reply, true));
  app.post('/v1/account/login', (req, reply) => signIn(req, reply, false));
  app.post('/v1/account/logout', async (req, reply) => {
    checkOrigin(req);
    const identity = await sessionIdentity(req);
    if (identity) await db.query('DELETE FROM sessions WHERE hash=$1', [sessionHash(req)]);
    setCookie(reply, '');
    return { account: null };
  });
  app.post('/v1/account/profile', { preHandler: requireAccount }, async (req) => {
    const { displayName, bio } = req.body || {};
    if (
      typeof displayName !== 'string' ||
      !displayName.trim() ||
      displayName.length > 48 ||
      typeof bio !== 'string' ||
      bio.length > 200 ||
      /[\u0000-\u001f\u007f]/.test(displayName) ||
      bio.includes('\u0000')
    )
      fail(400, 'Choose a display name up to 48 characters and a bio up to 200.');
    const { rows } = await db.query(
      `UPDATE accounts SET display_name=$2, bio=$3 WHERE id=$1
       RETURNING handle,display_name,bio,privy_subject_hash IS NOT NULL AS email_login`,
      [req.identity.owner, displayName.trim(), bio.trim()],
    );
    return { account: profile(rows[0]) };
  });
  app.post('/v1/account/password', { preHandler: requireAccount }, async (req) => {
    const { current, password } = req.body || {};
    checkPassword(current);
    checkPassword(password);
    const owner = req.identity.owner;
    await throttle('password:' + owner, 10);
    const {
      rows: [user],
    } = await db.query('SELECT password_hash FROM accounts WHERE id=$1', [owner]);
    if (!(await matches(current, user.password_hash))) fail(400, 'Incorrect current password.');
    const digest = await passwordHash(password);
    await transaction(async (client) => {
      const { rowCount } = await client.query(
        'UPDATE accounts SET password_hash=$2, backup_hash=NULL WHERE id=$1 AND password_hash=$3',
        [owner, digest, user.password_hash],
      );
      if (!rowCount) fail(409, 'Sign in again before changing your password.');
      await client.query('DELETE FROM wallet_challenges WHERE account_id=$1', [owner]);
      await client.query('DELETE FROM sessions WHERE account_id=$1 AND hash<>$2', [owner, sessionHash(req)]);
    });
    return { changed: true };
  });
}
