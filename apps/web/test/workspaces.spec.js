import { test, expect } from 'playwright/test';
import { randomUUID } from 'node:crypto';

const button = (root, name) => root.getByRole('button', { name, exact: true });
const nav = (page, tab) => button(page.getByRole('navigation', { name: 'Workspace' }), tab).click();
const dialog = (page) => page.getByRole('dialog');
const password = randomUUID();

async function signup(page, handle) {
  await dialog(page).getByLabel('Handle', { exact: true }).fill(handle);
  await dialog(page).getByLabel('Password', { exact: true }).fill(password);
  await button(dialog(page), 'Create account').click();
  await expect(button(page, 'Account settings for @' + handle)).toBeVisible();
}

async function fits(page) {
  const initial = page.viewportSize();
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize(initial);
}

// Only the local test harness enables these writes. Never register test traders
// on an arbitrary server passed to CHART_TEST_URL.
test('accounts save and share rules, isolate paper positions and scope agent credentials', async ({
  browser,
  baseURL,
}, info) => {
  test.skip(process.env.BONSAI_ACCOUNT_TESTS !== '1' || baseURL !== 'http://127.0.0.1:3157');
  test.setTimeout(90000);
  const firstContext = await browser.newContext({ baseURL, viewport: { width: 1440, height: 950 } });
  const secondContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const first = await firstContext.newPage();
  const second = await secondContext.newPage();
  const errors = [];
  for (const page of [first, second]) {
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.origin === baseURL || url.protocol === 'blob:' ? route.continue() : route.abort();
    });
  }
  const capture = async (page, name) => {
    if (process.env.BONSAI_CAPTURE_UI)
      await page.screenshot({ path: info.outputPath(name + '.png'), fullPage: true });
  };
  try {
    await first.goto('/#demo-15m');
    await expect(first.locator('.model')).toContainText('672 × 15m');
    await button(first, 'Save run').click();
    await button(dialog(first), 'Create account').click();
    await capture(first, 'signup');
    await signup(first, 'river_pine');
    await expect(first.getByText('Saved privately', { exact: false })).toBeVisible();
    await button(first, 'View portfolio').click();
    await expect(first.locator('.strategyCard')).toContainText('RSI recovery');
    await expect(first.locator('.strategyCard')).toContainText('Private');
    await button(first, 'Backtests').click();
    await expect(first.locator('.runHistory')).toContainText('672 candles');
    await button(first, 'Reopen').click();
    await expect(first.locator('.model')).toContainText('672 × 15m');
    await nav(first, 'Portfolio');
    await button(first, 'Edit profile').click();
    await dialog(first).getByLabel('Display name').fill('River Pine');
    await dialog(first).getByLabel('Bio').fill('Exploring RSI reversals on Solana.');
    await button(dialog(first), 'Save profile').click();
    await expect(dialog(first)).toHaveCount(0);
    await button(first, 'Strategies').click();
    await button(first, 'Publish').click();
    await expect(dialog(first)).toContainText('Anyone can view and copy');
    await button(dialog(first), 'Publish').click();
    const link = first.getByRole('link', { name: 'View public strategy' });
    await expect(link).toBeVisible();
    await button(first, 'Start live tracking').click();
    await button(dialog(first), 'Start tracking').click();
    await expect(button(first, 'Stop tracking')).toBeVisible();
    await fits(first);
    await capture(first, 'library');
    const shared = '/' + (await link.getAttribute('href'));
    await second.goto(shared);
    await expect(second.locator('.publicDetail')).toContainText('RSI recovery');
    await fits(second);
    await capture(second, 'detail-mobile');
    await second.locator('.profileTag').click();
    await expect(second.getByRole('heading', { name: 'River Pine' })).toBeVisible();
    await expect(second.locator('.publicProfile')).toContainText('Exploring RSI reversals');
    await second.getByRole('link', { name: 'View strategy' }).click();
    await button(second, 'Try in Studio').click();
    await expect(second.locator('.model')).toContainText('672 × 15m');
    await nav(second, 'Traders');
    await button(second, 'Leaderboard').click();
    await expect(second.locator('.rank').first()).toContainText('#1');
    await fits(second);
    await capture(second, 'ranking-mobile');
    await second.getByRole('link', { name: 'View strategy' }).first().click();
    await button(second, 'Clone strategy').click();
    await button(dialog(second), 'Create account').click();
    await signup(second, 'forest_fox');
    await expect(second.locator('.strategyCard')).toContainText('Private');
    await fits(second);
    await button(second, 'Open in Studio').click();
    await expect(second.locator('.model')).toContainText('672 × 15m');
    await nav(second, 'Bots');
    await expect(second.getByLabel('Workspace API token')).toHaveCount(0);
    await button(second, 'Create paper bot').click();
    await expect(second.locator('.botRow')).toContainText('stopped');
    await button(second, 'start').click();
    await expect(second.locator('.botRow')).toContainText('running');
    await nav(second, 'Portfolio');
    await expect(second.locator('.portfolioTotals')).toContainText('$10,000.00');
    await expect(second.locator('.portfolioTotals')).toContainText('1 of 1 running');
    await fits(second);
    await capture(second, 'portfolio-mobile');
    await nav(second, 'Traders');
    await button(second, 'Live').click();
    await expect(second.locator('.liveStatus')).toBeVisible();
    await fits(second);
    await second.getByRole('link', { name: 'View strategy' }).click();
    await button(second, 'Follow').click();
    await expect(button(second, 'Unfollow')).toBeVisible();
    await button(second, 'Copy paper trades').click();
    await dialog(second).getByLabel('Paper budget (USD)').fill('500');
    await button(dialog(second), 'Start paper copy').click();
    await expect(second.locator('.copyCard')).toContainText('$500.00 budget');
    await fits(second);
    await capture(second, 'copy-mobile');
    await nav(second, 'Traders');
    await button(second, 'Following').click();
    await expect(second.locator('.followCard')).toContainText('River Pine');
    await button(second, 'Unfollow').click();
    await expect(second.getByText('Follow your first trader')).toBeVisible();
    await second.getByRole('link', { name: 'My paper copies' }).click();
    await button(second, 'Stop copying').click();
    await button(dialog(second), 'Stop copying').click();
    await expect(second.locator('.copyCard')).toContainText('Stopped');
    await button(second, 'Remove copy').click();
    await button(dialog(second), 'Delete permanently').click();
    await expect(second.getByText('No paper copies yet')).toBeVisible();
    await second.goto(shared);
    await button(second, 'Copy paper trades').click();
    await button(dialog(second), 'Start paper copy').click();
    await expect(second.locator('.copyCard')).toContainText('$1,000.00 budget');
    await nav(first, 'Portfolio');
    await expect(first.locator('.portfolioTotals')).toContainText('0 of 0 running');
    await nav(second, 'Agent');
    await button(second, 'My workspace').click();
    await button(second, 'Issue agent token').click();
    await button(second, 'Test connection').click();
    await expect(second.locator('.verified')).toContainText('MCP connected');
    await button(second, 'Revoke').click();
    await expect(button(second, 'Revoked')).toBeVisible();
    await nav(first, 'Agent');
    await button(first, 'My workspace').click();
    await expect(first.locator('.credentials')).toContainText('No credentials issued');
    await nav(first, 'Portfolio');
    await button(first, 'Strategies').click();
    await button(first, 'Unpublish').click();
    await button(dialog(first), 'Make private').click();
    await expect(first.locator('.visibility')).toHaveText('Private');
    await nav(second, 'Portfolio');
    await button(second, 'Copies').click();
    await expect(second.locator('.copyCard')).toContainText('Stopped');
    await first.goto(shared);
    await expect(first.getByRole('main').getByRole('alert')).toContainText('Strategy not found');
    await nav(second, 'Portfolio');
    await button(second, 'Strategies').click();
    await expect(second.locator('.strategyCard')).toContainText('RSI recovery');
    await button(second, 'Account settings for @forest_fox').click();
    await button(dialog(second), 'Sign out').click();
    await expect(second.getByRole('heading', { name: 'Your trading workspace' })).toBeVisible();
    await button(second.getByRole('banner'), 'Sign in').click();
    await dialog(second).getByLabel('Handle').fill('forest_fox');
    await dialog(second).getByLabel('Password', { exact: true }).fill(password);
    await button(dialog(second), 'Sign in').click();
    await expect(second.locator('.strategyCard')).toContainText('RSI recovery');
    await second.reload();
    await expect(second.locator('.strategyCard')).toContainText('RSI recovery');
    await button(second, 'Delete RSI recovery').click();
    await button(dialog(second), 'Delete permanently').click();
    await expect(second.getByText('Your strategy library is empty')).toBeVisible();
    await nav(second, 'Bots');
    await button(second, 'stop').click();
    await button(second, 'Delete bot').click();
    await button(dialog(second), 'Delete permanently').click();
    await expect(second.getByText('No paper bots yet')).toBeVisible();
    const anotherTab = await second.context().newPage();
    await anotherTab.goto('/#workspace');
    await expect(anotherTab.locator('.credentials')).toContainText('Revoked');
    await button(second, 'Account settings for @forest_fox').click();
    await button(dialog(second), 'Sign out').click();
    await expect(anotherTab.getByLabel('Workspace API token')).toBeVisible();
    await expect(anotherTab.locator('.credentials')).toHaveCount(0);
    await anotherTab.close();
    expect(errors).toEqual([]);
  } finally {
    if (errors.length) console.error(errors);
    await firstContext.close();
    await secondContext.close();
  }
});
