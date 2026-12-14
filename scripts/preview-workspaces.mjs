// Launch the full app against a new, disposable PostgreSQL cluster. There is
// deliberately no option to pass an existing server, URL or data directory.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { defaultMarket, demoHistory, template } from '@tailsmith/core';
import { reviewConfig, startGate } from './staging/gate.mjs';

const { hostname: host, port: webPort, origin } = new URL('http://127.0.0.1:3148');
const next = 'node_modules/next/dist/bin/next';
const args = process.argv.slice(2);
const staging = args.length === 1 && args[0] === '--staging' ? reviewConfig(process.env) : null;
if (!staging && args.some((arg) => arg !== '--examples'))
  throw Error('Usage: yarn preview:workspaces [--examples]');
const values = !staging && existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
const apiKey = process.env.COINGECKO_API_KEY || values.COINGECKO_API_KEY;
if (!apiKey) throw Error('Set COINGECKO_API_KEY in the shell or the root .env file.');

// Do not pass other project secrets, PG* connection settings or deployment flags to children.
const base = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR };
const local = resolve('.local/workspace-postgres/native/bin');
const bin = process.env.PG_BINDIR || (existsSync(join(local, 'initdb')) ? local : '');
function postgres(command, ...params) {
  return execFileSync(join(bin, command), params, { env: base, stdio: ['ignore', 'ignore', 'inherit'] });
}
try {
  postgres('initdb', '--version');
  postgres('postgres', '--version');
} catch {
  throw Error('Install PostgreSQL with initdb and postgres on PATH or set PG_BINDIR to its bin directory.');
}

async function freePort(port) {
  const server = createServer().listen(port, host);
  await once(server, 'listening');
  const selected = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return selected;
}

async function example(displayName, strategy, timeframe, signal, track = false) {
  const handle = displayName.toLowerCase() + '_demo';
  const headers = { origin, 'content-type': 'application/json', 'x-bonsai-user': handle };
  async function post(path, body) {
    const res = await fetch(origin + '/api/v1/' + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'error',
      signal,
    });
    const data = await res.json();
    if (!res.ok) throw Error(path + ' failed. ' + (data.error || res.status));
    if (path === 'account/signup') headers.cookie = res.headers.get('set-cookie').split(';')[0];
    return data;
  }
  await post('account/signup', { handle, password: randomBytes(32).toString('hex') });
  await post('account/profile', {
    displayName,
    bio: 'Local demo account. Testing ' + timeframe + ' candles.',
  });
  const saved = await post('library', {
    pool: defaultMarket.address,
    history: demoHistory,
    strategy,
    timeframe,
  });
  await post('library/' + saved.id + '/publish', {});
  if (track) await post('library/' + saved.id + '/live', {});
  await post('account/logout', {});
}

await freePort(Number(webPort));
const env = {
  ...base,
  NODE_ENV: 'production',
  NEXT_TELEMETRY_DISABLED: '1',
  BONSAI_REVIEW_BUILD: staging ? '1' : '',
  WEB_ORIGIN: staging?.origin || origin,
  NEXT_PUBLIC_API_URL: '/api',
  API_TOKEN: '',
  DATABASE_URL: '',
  DATABASE_SSL_CA: '',
  DATABASE_SSL_CA_FILE: '',
};
if (!staging) execFileSync(process.execPath, [next, 'build', 'apps/web'], { env, stdio: 'inherit' });
else if (process.env.BONSAI_REVIEW_BUILD !== '1' || !existsSync('apps/web/.next/BUILD_ID'))
  throw Error('Build the private review image first.');

const port = await freePort(0);
const dir = mkdtempSync(join(tmpdir(), 'bonsai-preview-'));
const data = join(dir, 'data');
const controller = new AbortController();
const { signal } = controller;
for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(name, () => controller.abort());
const children = [];
function start(label, command, params, environment = env) {
  const child = spawn(command, params, { env: environment, stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr.on('data', (chunk) => {
    if (!signal.aborted) process.stderr.write(chunk);
  });
  const done = once(child, 'exit').then(
    ([code, cause]) => {
      if (!signal.aborted)
        controller.abort(Error(label + ' stopped unexpectedly (' + (cause ?? code) + ').'));
    },
    (error) => controller.abort(error),
  );
  children.push({ child, done });
  return done;
}

let databaseStopped;
try {
  const password = randomBytes(32).toString('hex');
  const secret = join(dir, 'password');
  writeFileSync(secret, password + '\n', { mode: 0o600 });
  postgres(
    'initdb',
    '--pgdata=' + data,
    '--username=bonsai',
    '--auth=scram-sha-256',
    '--pwfile=' + secret,
    '--locale=C',
    '--encoding=UTF8',
    '--no-sync',
  );
  unlinkSync(secret);
  // Keep the server in our process group, including on a terminal interrupt.
  databaseStopped = start(
    'PostgreSQL',
    join(bin, 'postgres'),
    [
      '-D',
      data,
      '-h',
      host,
      '-p',
      String(port),
      '-c',
      'unix_socket_directories=',
      '-c',
      'log_min_messages=warning',
    ],
    base,
  );
  env.DATABASE_URL = 'postgresql://bonsai:' + password + '@' + host + ':' + port + '/postgres';
  env.COINGECKO_API_KEY = apiKey;
  env.PRIVY_EMAIL_APP_ID = process.env.PRIVY_EMAIL_APP_ID || values.PRIVY_EMAIL_APP_ID || '';
  env.PRIVY_APP_ID = process.env.PRIVY_APP_ID || values.PRIVY_APP_ID || '';
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const client = new pg.Client({
      connectionString: env.DATABASE_URL,
      connectionTimeoutMillis: 1000,
      ssl: false,
    });
    try {
      await client.connect();
      break;
    } catch (error) {
      if (attempt >= 60) throw error;
    } finally {
      await client.end();
    }
    await wait(100, undefined, { signal });
  }
  // The worker migrates this new database before sending its first heartbeat.
  await freePort(Number(webPort));
  start('Worker', process.execPath, ['apps/api/src/worker.js']);
  start('Web', process.execPath, [next, 'start', 'apps/web', '--hostname', host, '--port', webPort]);
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const health = await fetch(origin + '/api/health', {
      signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]),
      redirect: 'error',
    })
      .then((r) => r.ok && r.json())
      .catch(() => null);
    if (health?.capabilities?.paperBots) break;
    if (attempt >= 100) throw Error('The local web server or worker did not start.');
    await wait(150, undefined, { signal });
  }
  if (args.includes('--examples')) {
    console.log('Publishing three local examples using CoinGecko candles…');
    await example('River', template, '15m', signal);
    await example('Moss', { ...template, name: 'Measured entries', orderUsd: 50 }, '5m', signal, true);
    await example('Cedar', { ...template, name: 'Hourly reversals', orderUsd: 200 }, '1h', signal);
  }
  if (staging) {
    await startGate(staging, Number(webPort), signal);
    console.log('Private review is ready. This instance shuts down in 45 minutes.');
    setTimeout(() => controller.abort(), 45 * 60 * 1000).unref();
  } else {
    console.log('\nOpen ' + origin + (args.includes('--examples') ? '/#leaderboard' : '/'));
    if (args.includes('--examples'))
      console.log('Follow Moss and copy future paper fills at ' + origin + '/#live');
    console.log('Press Ctrl+C to stop and discard this preview database.\n');
  }
  signal.throwIfAborted();
  await once(signal, 'abort');
} catch (error) {
  if (!signal.aborted) throw error;
} finally {
  controller.abort();
  for (const { child } of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGINT');
  }
  // PostgreSQL handles SIGINT with a fast shutdown, even with clients connected.
  await databaseStopped;
  rmSync(dir, { recursive: true, force: true });
  await Promise.all(children.map(({ done }) => done));
  console.log('Preview stopped and temporary database removed.');
}
if (signal.reason.name !== 'AbortError') throw signal.reason;
