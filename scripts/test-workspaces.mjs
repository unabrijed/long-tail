// Run against a disposable schema on a local test server. No project secrets or
// real market requests are needed. Build the same-origin Next app first.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { isolatedDatabase } from '../apps/api/test/database.js';
import { testSession } from '../apps/api/test/privy-session.js';
import { createServer } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';

const dbURL = new URL(process.env.TEST_DATABASE_URL || 'postgresql://localhost/');
if (!process.env.TEST_DATABASE_URL || !['localhost', '127.0.0.1', '[::1]'].includes(dbURL.hostname))
  throw Error('Use a loopback TEST_DATABASE_URL dedicated to integration tests.');
const origin = 'http://127.0.0.1:3157';
const options = {
  stdio: 'inherit',
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR,
    NODE_ENV: 'production',
    COINGECKO_API_KEY: 'fixture',
    WEB_ORIGIN: origin,
    NEXT_PUBLIC_API_URL: '/api',
    NEXT_TELEMETRY_DISABLED: '1',
  },
};
const run = (...args) => spawn(process.execPath, args, options);
const probe = createServer();
probe.listen(3157, '127.0.0.1');
await once(probe, 'listening');
probe.close();
await once(probe, 'close');
// Each browser scenario gets fresh users and fresh per-IP rate limits.
for (const suite of ['workspaces', 'wallet', 'email']) {
  let web;
  const database = await isolatedDatabase(dbURL.href);
  try {
    options.env.DATABASE_URL = database.url;
    const appId = 'c' + '0'.repeat(24);
    const email = suite === 'email' ? await testSession(appId) : null;
    options.env.PRIVY_APP_ID = suite === 'wallet' ? appId : '';
    options.env.PRIVY_EMAIL_APP_ID = email ? appId : '';
    options.env.BONSAI_TEST_JWK = email ? JSON.stringify(email.key) : '';
    const [exit] = await once(run('apps/api/src/migrate.js'), 'exit');
    if (exit !== 0) throw Error('Migration failed.');
    web = run(
      '--import',
      './apps/api/test/mock-market.js',
      'node_modules/next/dist/bin/next',
      'start',
      'apps/web',
      '--hostname',
      '127.0.0.1',
      '--port',
      '3157',
    );
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (web.exitCode !== null) break;
      const res = await fetch(origin + '/api/health').catch(() => null);
      if (res?.ok && (await res.json()).database === 'connected') {
        ready = true;
        break;
      }
      await wait(100);
    }
    if (!ready || web.exitCode !== null)
      throw Error('Build the web app with NEXT_PUBLIC_API_URL=/api and free port 3157.');
    const runner = spawn(
      process.execPath,
      [
        'node_modules/playwright/cli.js',
        'test',
        suite + '.spec.js',
        '--output=test-results/' + suite,
        ...process.argv.slice(2),
      ],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          BONSAI_ACCOUNT_TESTS: '1',
          BONSAI_TEST_SESSION: email?.token || '',
          CHART_TEST_URL: origin,
        },
      },
    );
    const [code] = await once(runner, 'exit');
    process.exitCode = code ?? 1;
  } finally {
    if (web?.exitCode === null) {
      const stopped = once(web, 'exit');
      web.kill('SIGTERM');
      await stopped;
    }
    await database.close();
  }
  if (process.exitCode) break;
}
