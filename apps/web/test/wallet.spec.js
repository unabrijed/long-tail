import { test, expect } from 'playwright/test';
import { randomUUID } from 'node:crypto';
import { installWallet } from './browser-wallet.js';

const button = (root, name) => root.getByRole('button', { name, exact: true });
const dialog = (page) => page.getByRole('dialog');

test('Solana sign-in, backup recovery, and a separate wallet confirmation per Jupiter swap', async ({
  page,
  baseURL,
}, info) => {
  test.skip(process.env.BONSAI_ACCOUNT_TESTS !== '1' || baseURL !== 'http://127.0.0.1:3157');
  test.setTimeout(90000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const f = await installWallet(page);
  let quotes = 0;
  let confirmed = false;
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === baseURL || url.protocol === 'blob:') return route.continue();
    const headers = {
      'access-control-allow-origin': baseURL,
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 });
    if (url.origin === 'https://api.jup.ag' && url.pathname === '/swap/v2/build') {
      quotes++;
      expect(request.method()).toBe('GET');
      expect(url.searchParams.get('taker')).toBe(f.owner);
      expect(url.searchParams.get('amount')).toBe('10000000');
      return route.fulfill({ headers, json: f.build });
    }
    if (url.hostname === 'solana-mainnet.rpc.privy.systems') {
      const { id, method, params } = request.postDataJSON();
      if (method === 'getSignatureStatuses' && !confirmed)
        return route.fulfill({
          headers,
          json: { jsonrpc: '2.0', id, result: { context: { slot: 1 }, value: [null] } },
        });
      return route.fulfill({ headers, json: { jsonrpc: '2.0', id, result: f.answer(method, params) } });
    }
    return route.abort();
  });
  const capture = async (name) => {
    if (process.env.BONSAI_CAPTURE_UI)
      await page.screenshot({ path: info.outputPath(name + '.png'), fullPage: true });
  };
  const fits = async () => {
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.setViewportSize({ width: 1280, height: 940 });
  };
  const handle = 'fern_wallet';
  const account = button(page, 'Account settings for @' + handle);
  const login = async () => {
    await button(page.getByRole('banner'), 'Sign in').click();
    await expect(dialog(page).getByLabel('Email address')).toBeVisible();
    await expect(dialog(page).locator('input[type=password]')).toHaveCount(0);
    await button(dialog(page), 'Other sign-in options').click();
  };
  const signout = async () => {
    await account.click();
    await button(dialog(page), 'Sign out').click();
    await expect(account).toHaveCount(0);
  };
  await page.goto('/#demo-5m');
  await login();
  await button(dialog(page), 'Sign in with a wallet').click();
  await button(dialog(page), 'Connect Test wallet').click();
  await button(dialog(page), 'Create a wallet account').click();
  await dialog(page).getByLabel('Handle').fill(handle);
  await button(dialog(page), 'Sign and create account').click();
  await expect(account).toBeVisible();
  await account.click();
  await button(dialog(page), 'Wallet & recovery').click();
  await expect(dialog(page)).toContainText(f.owner);
  await capture('linked');
  await button(dialog(page), 'Create backup code').click();
  await button(dialog(page), 'Generate backup code').click();
  const code = await dialog(page).locator('.backupCode code').innerText();
  expect(code.length).toBe(47);
  await button(dialog(page), 'I saved my code').click();
  await signout();
  await login();
  await button(dialog(page), 'Sign in with a wallet').click();
  await button(dialog(page), 'Connect Test wallet').click();
  await button(dialog(page), 'Sign in with this wallet').click();
  await expect(account).toBeVisible();
  await expect(button(page, 'Swap')).toBeVisible();
  await fits();
  await capture('studio');
  await button(page, 'Swap').click();
  await expect(page.getByRole('heading', { name: 'Wallet swap' })).toBeVisible();
  await expect(page.locator('.swapDetails')).toContainText(f.owner);
  const input = page.getByLabel('You pay', { exact: true });
  await input.fill('0.01');
  await button(page, 'Reverse swap direction').click();
  await expect(input).toHaveValue('');
  await button(page, 'Reverse swap direction').click();
  await input.fill('0.01');
  const getQuote = () => button(page, 'Get live quote').click();
  await getQuote();
  await expect(page.locator('.swapReview')).toContainText('0.597 USDC');
  await expect(button(page, 'Review in wallet')).toBeDisabled();
  expect(f.state.signatures).toBe(0);
  await fits();
  await capture('quote');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('quote-mobile');
  await page.getByRole('checkbox').check();
  await input.fill('0.02');
  await expect(button(page, 'Review in wallet')).toHaveCount(0);
  await input.fill('0.01');
  await getQuote();
  await page.getByRole('checkbox').check();
  page.once('dialog', (prompt) => prompt.dismiss());
  await button(page, 'Review in wallet').click();
  await expect(page.locator('.swapCard').getByRole('alert')).toContainText('Nothing was submitted');
  expect(f.state.broadcasts).toBe(0);
  expect(f.state.signatures).toBe(0);
  await getQuote();
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await page.getByRole('checkbox').check();
  page.once('dialog', (prompt) => prompt.accept());
  await button(page, 'Review in wallet').click();
  const outcome = page.locator('.swapOutcome');
  await expect(outcome).toContainText('Confirming on Solana');
  const signature = await outcome.locator('code').innerText();
  await expect.poll(() => f.state.broadcasts).toBe(1);
  await account.click();
  await button(dialog(page), 'Close').click();
  await expect(outcome).toContainText(signature);
  await expect(button(page, 'Get live quote')).toHaveCount(0);
  confirmed = true;
  await page.reload();
  await expect(outcome).toContainText(signature);
  await expect(page.locator('.swapOutcome')).toContainText('Confirmed on Solana');
  expect(quotes).toBe(3);
  expect(f.state.broadcasts).toBe(1);
  expect(f.state.signatures).toBe(1);
  await button(page, 'New swap').click();
  await expect(input).toHaveValue('');
  expect(
    await page.evaluate((address) => sessionStorage.getItem('bonsai:swap:' + address), f.owner),
  ).toBeNull();
  await signout();
  await login();
  await button(dialog(page), 'Use an existing password').click();
  await button(dialog(page), 'Forgot password?').click();
  await dialog(page).getByLabel('Handle').fill(handle);
  await dialog(page).getByLabel('Backup code').fill(code);
  const password = randomUUID();
  await dialog(page).getByLabel('New password', { exact: true }).fill(password);
  await dialog(page).getByLabel('Confirm new password').fill(password);
  await button(dialog(page), 'Reset password').click();
  await button(dialog(page), 'Back to sign in').click();
  await dialog(page).getByLabel('Handle').fill(handle);
  await dialog(page).getByLabel('Password', { exact: true }).fill(password);
  await button(dialog(page), 'Sign in').click();
  await expect(account).toBeVisible();
  await expect(page.getByText('Link a wallet to your account before getting a quote.')).toBeVisible();
  await button(page, 'Wallet & recovery').click();
  await button(dialog(page), 'Link wallet').click();
  await button(dialog(page), 'Connect Test wallet').click();
  await dialog(page).getByLabel('Current password').fill(password);
  await button(dialog(page), 'Sign and link wallet').click();
  await expect(button(dialog(page), 'Unlink wallet')).toBeVisible();
  await button(dialog(page), 'Close').click();
  await expect(page.locator('.swapDetails')).toContainText(f.owner);
  expect(errors).toEqual([]);
});
