import {createHash,timingSafeEqual} from 'node:crypto';
export const hash=value=>createHash('sha256').update(value).digest('hex');
export function equal(a,b){return timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)))}
export async function identify(token,adminToken,db){if(!token)return null;if(adminToken&&equal(token,adminToken))return {owner:'operator',scopes:['read','strategy:write','bots:control','tokens:manage']};if(!db)return null;const {rows}=await db.query('SELECT owner,scopes,target FROM agent_tokens WHERE hash=$1 AND revoked_at IS NULL',[hash(token)]);return rows[0]||null}
