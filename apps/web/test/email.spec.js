import { test, expect } from 'playwright/test';
import { randomInt, randomUUID } from 'node:crypto';

test('email codes open one private workspace without passwords, handles or wallets', async ({
  page,
  baseURL,
}, info) => {
  test.skip(
    process.env.BONSAI_ACCOUNT_TESTS !== '1' ||
      baseURL !== 'http://127.0.0.1:3157' ||
      !process.env.BONSAI_TEST_SESSION,
  );
  test.setTimeout(90000);
  const appId = 'c' + '0'.repeat(24);
  const email = 'cedar@example.invalid';
  const code = String(randomInt(100000, 1000000));
  const token = process.env.BONSAI_TEST_SESSION;
  const { sub } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
  const user = {
    id: sub,
    created_at: Math.floor(Date.now() / 1000),
    linked_accounts: [{ type: 'email', address: email, verified_at: Math.floor(Date.now() / 1000) }],
    mfa_methods: [],
    has_accepted_terms: true,
    is_guest: false,
  };
  const errors = [];
  let sent = 0,
    verified = 0,
    exchanges = 0,
    logouts = 0;
  page.on('pageerror', (e) => errors.push(e.name));
  // Intercept all provider requests. Never send a code or use a real account.
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === baseURL || url.protocol === 'blob:') {
      if (url.pathname === '/api/v1/account/privy') {
        exchanges++;
        expect(req.postDataJSON()).toEqual({});
        expect(req.headers().authorization === 'Bearer ' + token).toBe(true);
        if (exchanges === 1)
          return route.fulfill({ status: 503, json: { error: 'Please sign in again.' } });
      }
      return route.continue();
    }
    const headers = {
      'access-control-allow-origin': baseURL,
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'POST, GET, OPTIONS',
      'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*',
    };
    if (url.hostname === 'explorer-api.walletconnect.com')
      return route.fulfill({ headers, json: { listings: {}, total: 0 } });
    if (url.hostname !== 'auth.privy.io') return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    if (url.pathname === '/api/v1/apps/' + appId)
      return route.fulfill({
        headers,
        json: {
          id: appId,
          name: 'Bonsai test',
          email_auth: true,
          allowlist_config: {},
          allowlist_enabled: false,
          theme: 'light',
          accent_color: '#076b50',
          wallet_auth: false,
          captcha_enabled: false,
          allowed_domains: [],
          custom_oauth_providers: [],
          mfa_methods: [],
          embedded_wallet_config: {
            create_on_login: 'off',
            ethereum: { create_on_login: 'off' },
            solana: { create_on_login: 'off' },
          },
          smart_wallet_config: { enabled: false },
        },
      });
    if (url.pathname === '/api/v1/passwordless/init') {
      sent++;
      expect(req.postDataJSON().email).toBe(email);
      return route.fulfill({ headers, json: { success: true } });
    }
    if (url.pathname === '/api/v1/passwordless/authenticate') {
      if (req.postDataJSON().code !== code)
        return route.fulfill({ headers, status: 400, json: { error: 'Incorrect code' } });
      verified++;
      return route.fulfill({
        headers,
        json: {
          user,
          token,
          refresh_token: randomUUID(),
          is_new_user: verified === 1,
          session_update_action: 'set',
        },
      });
    }
    if (url.pathname === '/api/v1/users/me') return route.fulfill({ headers, json: user });
    if (url.pathname === '/api/v1/sessions/logout') logouts++;
    if (url.pathname.includes('/wallets')) errors.push('Unexpected wallet operation');
    return route.fulfill({ headers, json: { success: true } });
  });

  const dialog = page.getByRole('dialog');
  const button = (name) => dialog.getByRole('button', { name, exact: true });
  const verify = dialog.getByLabel('Verification code');
  const address = dialog.getByLabel('Email address');
  const account = page.getByRole('button', { name: /^Account settings for @/ });
  async function send() {
    await expect(address).toBeVisible();
    await expect(dialog.locator('input[type=password], input[name=handle]')).toHaveCount(0);
    await address.fill(email);
    await button('Continue with email').click({ timeout: 15000 });
    await expect(verify).toBeFocused();
    await expect(dialog.getByText('Resend in', { exact: false })).toBeDisabled();
  }
  async function confirm() {
    await verify.fill(code);
    await button('Sign in').click();
    await expect(account).toBeVisible({ timeout: 12000 });
    await expect(dialog).toHaveCount(0);
  }
  const capture = async (name) => {
    if (process.env.BONSAI_CAPTURE_UI)
      await dialog.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  };
  await page.goto('/#demo-15m');
  await expect(page.locator('.model')).toContainText('672 × 15m');
  await page.getByRole('button', { name: 'Save run' }).click();
  await expect(address).toBeFocused();
  await expect(button('Continue with email')).toBeEnabled({ timeout: 15000 });
  await capture('email');
  await send();
  await capture('code');
  await button('Change email').click();
  await expect(address).toHaveValue(email);
  await send();
  await verify.fill('000000');
  await button('Sign in').click();
  await expect(dialog.getByRole('alert')).toContainText('code');
  expect(exchanges).toBe(0);
  // A valid code can still encounter an unavailable workspace. Clear the temporary
  // provider session and keep the address so the user can try again.
  await verify.fill(code);
  await button('Sign in').click();
  await expect(dialog.getByRole('alert')).toContainText('Please sign in again.');
  await expect(address).toHaveValue(email);
  await expect(account).toHaveCount(0);
  expect(logouts).toBe(1);
  await send();
  await confirm();
  const handle = await account.getAttribute('aria-label');
  expect(handle).toMatch(/@trader_[a-f0-9]+$/);
  await expect(page.getByText('Saved privately', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'View portfolio' }).click();
  await expect(page.locator('.strategyCard')).toContainText('RSI recovery');
  await page.reload();
  await expect(account).toHaveAttribute('aria-label', handle);
  await account.click();
  await expect(dialog).toContainText('Email via Privy');
  await button('Sign out').click();
  await expect(account).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByRole('banner').getByRole('button', { name: 'Sign in' }).click();
  await send();
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await capture('code-phone');
  await confirm();
  await expect(account).toHaveAttribute('aria-label', handle);
  await page.goto('/#library');
  await expect(page.locator('.strategyCard')).toContainText('RSI recovery');
  expect({ sent, verified, exchanges, logouts, errors }).toEqual({
    sent: 4,
    verified: 3,
    exchanges: 3,
    logouts: 3,
    errors: [],
  });
});
