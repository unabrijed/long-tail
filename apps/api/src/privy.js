import { randomBytes, randomUUID } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { db, transaction } from './store.js';
import { hash } from './auth.js';
import {
  checkOrigin,
  emailAppId,
  fail,
  newSession,
  profile,
  sessionHash,
  setCookie,
  throttle,
  validHandle,
} from './accounts.js';

let keys, keyApp;
function verificationKeys(appId) {
  if (keyApp !== appId) {
    // Never follow a key URL supplied by the browser or taken from a token.
    const url = new URL('https://auth.privy.io/api/v1/apps/' + appId + '/jwks.json');
    keys = createRemoteJWKSet(url, { timeoutDuration: 5000 });
    keyApp = appId;
  }
  return keys;
}

async function verifyAccessToken(header, appId) {
  const token = header?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1];
  if (!token) fail(401, 'Sign in with email to continue.');
  let payload;
  try {
    ({ payload } = await jwtVerify(token, verificationKeys(appId), {
      algorithms: ['ES256'],
      issuer: 'privy.io',
      audience: appId,
      requiredClaims: ['exp', 'iat', 'sub', 'sid'],
    }));
  } catch (error) {
    if (error.code === 'ERR_JWKS_TIMEOUT' || error.code === 'ERR_JOSE_GENERIC' || error.name === 'TypeError')
      fail(503, 'Could not reach Privy. Please try again.');
    fail(401, 'Email sign-in expired or is invalid. Request a new code.');
  }
  if (
    payload.aud !== appId ||
    typeof payload.sid !== 'string' ||
    !payload.sid ||
    typeof payload.sub !== 'string' ||
    !/^did:privy:[a-zA-Z0-9_-]{1,128}$/.test(payload.sub) ||
    payload.iat > Date.now() / 1000 + 30 ||
    payload.linked_accounts !== undefined
  )
    fail(401, 'Invalid Privy access token.');
  return payload.sub;
}

// Use only a verified, app-scoped Privy identity. A client-supplied email, handle or
// wallet is never evidence of ownership. No email address is stored in Bonsai.
export async function privyAccount(client, appId, subject, reservedHandle) {
  const digest = hash(JSON.stringify([appId, subject]));
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [digest]);
  const { rows } = await client.query(
    'SELECT id,handle,display_name,bio FROM accounts WHERE privy_subject_hash=$1 FOR UPDATE',
    [digest],
  );
  if (rows[0]) return rows[0];
  for (let attempt = 0; attempt < 4; attempt++) {
    const handle = reservedHandle || 'trader_' + randomBytes(5).toString('hex');
    if (!validHandle(handle)) fail(400, 'Invalid account handle.');
    const result = await client.query(
      `INSERT INTO accounts(id,handle,display_name,privy_subject_hash) VALUES ($1,$2,$2,$3)
       ON CONFLICT(handle) DO NOTHING RETURNING id,handle,display_name,bio`,
      [randomUUID(), handle, digest],
    );
    if (result.rows[0]) return result.rows[0];
    if (reservedHandle) fail(409, 'That handle is already in use.');
  }
  fail(503, 'Could not create a profile. Please try again.');
}

export function registerPrivy(app) {
  app.post('/v1/account/privy', async (req, reply) => {
    checkOrigin(req);
    const id = emailAppId();
    if (!id || !db) fail(503, 'Email sign-in is unavailable on this deployment.');
    await throttle('privy:' + req.ip, 30);
    const subject = await verifyAccessToken(req.headers.authorization, id);
    const { account, secret } = await transaction(async (client) => {
      const cookie = sessionHash(req);
      if (cookie) {
        const existing = await client.query(
          'SELECT 1 FROM sessions WHERE hash=$1 AND expires_at>now() FOR UPDATE',
          [cookie],
        );
        if (existing.rowCount) fail(409, 'Already signed in. Refresh before switching accounts.');
      }
      const user = await privyAccount(client, id, subject);
      return {
        account: profile({ ...user, email_login: true }),
        secret: await newSession(client, req, user.id),
      };
    });
    setCookie(reply, secret);
    return { account };
  });
}
