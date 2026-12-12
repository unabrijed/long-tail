import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './tools.js';

const base = new URL(process.env.TAILSMITH_API_URL || 'http://localhost:4000');
if (base.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  throw Error('Remote API must use HTTPS');
}
async function request(path, method = 'GET', body) {
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      authorization: 'Bearer ' + (process.env.TAILSMITH_API_TOKEN || ''),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  return { ok: response.ok, data: await response.json() };
}
await createServer(request).connect(new StdioServerTransport());
