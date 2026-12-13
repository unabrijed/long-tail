// The same API serves the standalone Node process and this Next.js deployment.
// Serverless requests never listen on a port, run migrations or start a worker.
import { Readable } from 'node:stream';
import { app } from '@tailsmith/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handle(request) {
  const { pathname, search } = new URL(request.url);
  const headers = {};
  for (const name of [
    'accept',
    'authorization',
    'cookie',
    'x-bonsai-user',
    'content-type',
    'origin',
    'mcp-protocol-version',
    'access-control-request-method',
    'access-control-request-headers',
  ]) {
    const value = request.headers.get(name);
    if (value) headers[name] = value;
  }
  const res = await app.inject({
    url: pathname.slice('/api'.length) + search,
    method: request.method,
    headers,
    remoteAddress: (process.env.VERCEL && request.headers.get('x-real-ip')) || '127.0.0.1',
    payload: request.body ? Readable.fromWeb(request.body) : undefined,
    signal: request.signal,
    payloadAsStream: true,
  });
  const responseHeaders = new Headers({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' });
  for (const [name, value] of Object.entries(res.headers)) {
    if (name.startsWith('access-control-') || ['content-type', 'allow', 'vary', 'set-cookie'].includes(name))
      responseHeaders.set(name, String(value));
  }
  const empty = request.method === 'HEAD' || [204, 205, 304].includes(res.statusCode);
  const stream = res.stream();
  if (empty) stream.resume();
  return new Response(empty ? null : Readable.toWeb(stream), {
    status: res.statusCode,
    headers: responseHeaders,
  });
}

export { handle as GET, handle as HEAD, handle as POST, handle as DELETE, handle as OPTIONS };
