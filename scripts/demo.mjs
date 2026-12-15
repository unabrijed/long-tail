import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const { origin, hostname, port } = new URL('http://127.0.0.1:3162');
const next = 'node_modules/next/dist/bin/next';
const settings = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
const { PATH, HOME, TMPDIR } = process.env;
// Keep the demo independent of any configured workspace or wallet.
const env = {
  PATH,
  HOME,
  TMPDIR,
  WEB_ORIGIN: origin,
  NEXT_PUBLIC_API_URL: '/api',
  NEXT_TELEMETRY_DISABLED: '1',
  BONSAI_REVIEW_BUILD: '1',
  DATABASE_URL: '',
  API_TOKEN: '',
  PRIVY_APP_ID: '',
  PRIVY_EMAIL_APP_ID: '',
  COINGECKO_API_KEY: '',
};
execFileSync(process.execPath, [next, 'build', 'apps/web'], { env, stdio: 'inherit' });
env.COINGECKO_API_KEY = process.env.COINGECKO_API_KEY || settings.COINGECKO_API_KEY || '';
console.log('\nOpen ' + origin + '/#demo to test a rule. Press Ctrl+C to stop.');
if (!env.COINGECKO_API_KEY) console.log('No CoinGecko key configured. Choose Use practice data.');
try {
  execFileSync(process.execPath, [next, 'start', 'apps/web', '-H', hostname, '-p', port], {
    env,
    stdio: 'inherit',
  });
} catch (error) {
  if (error.signal !== 'SIGINT') throw error;
}
