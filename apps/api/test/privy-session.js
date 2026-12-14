import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';

// Only the isolated browser harness sees these ephemeral test credentials.
// No key, token, email code or test issuer is built into either application.
export async function testSession(appId) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const kid = randomUUID();
  const key = { ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'ES256' };
  const token = await new SignJWT({ sid: randomUUID() })
    .setProtectedHeader({ alg: 'ES256', kid })
    .setIssuer('privy.io')
    .setAudience(appId)
    .setSubject('did:privy:' + randomUUID())
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey);
  return { key, token };
}
