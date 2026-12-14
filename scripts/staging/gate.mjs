// Private HTTPS review deployments only. Railway terminates TLS. The web app,
// PostgreSQL and worker are local processes with no public ports of their own.
import { createServer, request } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';

export function reviewConfig(env) {
  const { RAILWAY_PUBLIC_DOMAIN: host, PORT, BONSAI_REVIEW_KEY: key } = env;
  const port = Number(PORT);
  if (
    !/^[a-z0-9-]+\.up\.railway\.app$/.test(host) ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    !/^[a-f0-9]{64}$/.test(key) ||
    env.DATABASE_URL ||
    env.API_TOKEN ||
    env.PRIVY_APP_SECRET
  )
    throw Error('Use a clean Railway review service, a generated domain and a random review key.');
  return { host, port, key: Buffer.from(key), origin: 'https://' + host };
}

export async function startGate({ host, port, key }, localPort, signal) {
  const gate = createServer((req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cache-Control', 'no-store');
    const supplied = Buffer.from(req.headers['x-bonsai-stage'] || '');
    if (
      req.headers.host !== host ||
      supplied.length !== key.length ||
      !timingSafeEqual(key, supplied) ||
      !req.url.startsWith('/') ||
      req.url.startsWith('//')
    ) {
      res.writeHead(404).end();
      return;
    }
    const headers = { ...req.headers };
    delete headers['x-bonsai-stage'];
    delete headers.connection;
    delete headers.upgrade;
    const upstream = request(
      { hostname: '127.0.0.1', port: localPort, method: req.method, path: req.url, headers },
      (response) => {
        const safe = { ...response.headers };
        for (const k of ['connection', 'keep-alive', 'cache-control', 'x-robots-tag']) delete safe[k];
        res.writeHead(response.statusCode, safe);
        response.on('error', () => res.destroy());
        response.pipe(res);
      },
    );
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });
  gate.listen({ host: '0.0.0.0', port, signal });
  await once(gate, 'listening');
  signal.addEventListener('abort', () => gate.closeAllConnections(), { once: true });
  return gate;
}
