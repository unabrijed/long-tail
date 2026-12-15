import { test, expect } from 'playwright/test';
import { backtest, template, defaultMarket } from '@tailsmith/core';
import { series, tinyPool } from './chart-fixtures';

const errors = new WeakMap();
const metadata = { pool: defaultMarket.address, timeframe: '5m' };
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function ready(page) {
  await page.goto('/');
  await expect(page.locator('.plotHost canvas').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.equityValue')).toBeVisible();
  // Lightweight Charts filters mouse events in the first 500 ms on browsers
  // without sourceCapabilities, to avoid translating touch events twice.
  await page.waitForFunction(() => 'sourceCapabilities' in MouseEvent.prototype || performance.now() >= 500);
}
test.beforeEach(async ({ page }) => {
  errors.set(page, []);
  page.on('pageerror', (error) => errors.get(page).push(error.message));
  await page.route('**/v1/pools?**', (route) => route.fulfill({ json: { pools: [] } }));
  await page.route('**/v1/candles?**', (route) => {
    const history = new URL(route.request().url()).searchParams.get('history');
    const data = { ...metadata, history, candles: series(history) };
    if (history === 'recent') return route.fulfill({ json: data });
    return route.fulfill({
      contentType: 'application/x-ndjson',
      body: '{"loaded":1000,"total":8640}\n' + JSON.stringify(data) + '\n',
    });
  });
});
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test('Studio opens in light mode with the default strategy actions in view', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  const paper = 'rgb(255, 255, 255)';
  await expect(page.locator('.chart')).toHaveCSS('background-color', paper);
  await expect(page.getByLabel('Strategy name')).toHaveCSS('background-color', paper);
  await expect(button(page, 'Run backtest')).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'Save run')).toBeInViewport({ ratio: 1 });
  await button(page, 'Indicators').click();
  await expect(page.locator('.indicatorOptions')).toHaveCSS('background-color', paper);
});

test('linked inspection, zoom, fills, fullscreen and refresh preserve the run', async ({ page }) => {
  await ready(page);
  const host = page.locator('.plotHost');
  const time = page.locator('.inspectTime');
  const stats = page.locator('.stats');
  const summary = await stats.innerText();
  const latest = await time.textContent();
  await host.hover({ position: { x: 180, y: 100 } });
  await expect(time).not.toHaveText(latest);
  const inspected = await time.textContent();
  const bar = series('recent').findIndex(
    ([t]) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' === inspected,
  );
  expect(bar).toBeGreaterThan(0);
  const run = backtest(template, series('recent'));
  await expect(page.locator('.paneCaption.rsi')).toContainText(run.decisions[bar].context.rsi.toFixed(2));
  await expect(page.locator('.equityValue')).toContainText(
    run.equity[bar].value.toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
    }),
  );
  await button(page, 'Fit history').click();
  await host.hover({ position: { x: 200, y: 100 } });
  await expect(time).not.toHaveText(inspected);
  const historical = await time.textContent();
  await button(page, 'Line chart').click();
  await button(page, 'Refresh market').click();
  await expect(button(page, 'Refresh market')).toBeEnabled();
  await host.hover({ position: { x: 200, y: 100 } });
  await expect(time).toHaveText(historical);
  await host.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(time).not.toHaveText(historical);
  await page.keyboard.press('End');
  await expect(time).toHaveText(latest);
  await expect(stats).toHaveText(summary, { useInnerText: true });
  await button(page, 'Fullscreen').click();
  await expect(page.locator('.expandedChart')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.expandedChart')).toHaveCount(0);
  await page.locator('.tabs button').nth(1).click();
  const sell = page.getByRole('button', { name: /^Show sell/ }).first();
  const when = await sell.innerText();
  await sell.click();
  await expect(page.locator('.tradeCard')).toContainText('Realized P&L');
  await expect(time).toContainText(when.trim());
  await button(page, 'Clear selected fill').click();
  await expect(page.locator('.tradeCard.pinned')).toHaveCount(0);
});

test('visiting Decisions keeps the chart view and indicator settings', async ({ page }) => {
  await ready(page);
  const host = page.locator('.plotHost');
  const time = page.locator('.inspectTime');
  const rsi = page.locator('.paneCaption.rsi');
  const split = await rsi.boundingBox();
  await page.mouse.move(split.x + 250, split.y - 1);
  await page.mouse.down();
  await page.mouse.move(split.x + 250, split.y - 31, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await rsi.boundingBox()).y).toBeLessThan(split.y - 15);
  const resized = (await rsi.boundingBox()).y;
  await button(page, 'Line chart').click();
  await button(page, 'Indicators').click();
  await button(page, 'EMA 9').click();
  await page.keyboard.press('Escape');
  await button(page, 'Fit history').click();
  await host.hover({ position: { x: 140, y: 85 } });
  await expect(time).toContainText('2025-11-09');
  const inspected = await time.textContent();
  await page.locator('.tabs').getByRole('button', { name: 'Decisions' }).click();
  await expect(page.locator('.inspector')).toBeVisible();
  await expect(host).toBeHidden();
  await page.locator('.inspector').getByRole('button', { name: 'Studio' }).click();
  await expect(button(page, 'Line chart')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.priceLegend .emaFast')).toBeVisible();
  await expect(page.locator('.equityValue')).toBeVisible();
  await expect.poll(async () => Math.abs((await rsi.boundingBox()).y - resized)).toBeLessThan(3);
  await host.hover({ position: { x: 140, y: 85 } });
  await expect(time).toHaveText(inspected);
});

test('Bots and Agent open on demand, clear workspace tokens and preserve the selected trade', async ({
  page,
}) => {
  await ready(page);
  await page.locator('.tabs button').nth(1).click();
  await page.locator('.fills td button').first().click();
  const selected = page.locator('.tradeCard.pinned');
  const trade = await selected.innerText();
  const nav = page.getByRole('navigation');
  const token = page.getByLabel('Workspace API token');
  await nav.getByRole('button', { name: 'Bots' }).click();
  await expect(page.getByRole('heading', { name: 'Paper bots' })).toBeVisible();
  await expect(selected).toBeHidden();
  await token.fill('temporary-test-value');
  await nav.getByRole('button', { name: 'Agent' }).click();
  await button(page, 'My workspace').click();
  await expect(page.getByRole('heading', { name: 'Agent access', exact: true })).toBeVisible();
  await expect(token).toHaveValue('');
  await nav.getByRole('button', { name: 'Bots' }).click();
  await expect(page.getByRole('heading', { name: 'Paper bots' })).toBeVisible();
  await expect(token).toHaveValue('');
  await nav.getByRole('button', { name: 'Studio' }).click();
  await expect(selected).toBeVisible();
  await expect(selected).toHaveText(trade, { useInnerText: true });
});

test('a high-turnover run can jump to its first and last fill without rendering thousands of rows', async ({
  page,
}) => {
  await ready(page);
  await button(page, '30D').click();
  await expect(page.locator('.model')).toContainText('8640 × 5m');
  await button(page, 'JSON').click();
  await page.getByLabel('Strategy JSON').fill(
    JSON.stringify({
      ...template,
      orderUsd: 1,
      entry: { field: 'openPositions', op: 'eq', value: 0 },
      exit: { field: 'openPositions', op: 'eq', value: 1 },
    }),
  );
  await button(page, 'Run backtest').click();
  await page
    .locator('.tabs')
    .getByRole('button', { name: /^Fills 8639/ })
    .click();
  const rows = page.locator('.fills tbody tr');
  await expect(rows).toHaveCount(50);
  await expect(page.locator('.fillPages')).toContainText('1–50 of 8,639');
  await button(page, 'Older fills').click();
  await expect(page.locator('.fillPages')).toContainText('51–100 of 8,639');
  await button(page, 'Oldest fills').click();
  await expect(rows).toHaveCount(39);
  await rows.last().getByRole('button').click();
  await expect(page.locator('.tradeCard.pinned')).toContainText('2025-10-13 00:05 UTC');
  await button(page, 'Newest fills').click();
  await rows.first().getByRole('button').click();
  await expect(page.locator('.tradeCard.pinned')).toContainText('2025-11-11 23:55 UTC');
});

test('full monthly history, indicator controls and stale overlays', async ({ page }) => {
  await ready(page);
  await button(page, '30D').click();
  await expect(page.locator('.model')).toContainText('8640 × 5m');
  await expect(page.locator('.stats strong').last()).toHaveText(
    backtest(template, series('30d'))
      .equity.at(-1)
      .value.toLocaleString('en-US', { style: 'currency', currency: 'USD' }),
  );
  await button(page, 'Fit history').click();
  await page.locator('.plotHost').hover({ position: { x: 10, y: 95 } });
  await expect(page.locator('.inspectTime')).toContainText('2025-10-13');
  await button(page, 'Indicators').click();
  await button(page, 'EMA 9').click();
  await button(page, 'EMA 21').click();
  await button(page, 'RSI 14').click();
  await expect(page.locator('.paneCaption.rsi')).toHaveCount(0);
  await expect(page.locator('.priceLegend .emaFast')).toBeVisible();
  await button(page, 'Use strategy defaults').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.paneCaption.rsi')).toBeVisible();
  await button(page, '15m').click();
  await expect(page.locator('.model')).toContainText('2880 × 15m');
  await button(page, '1h').click();
  await expect(page.locator('.model')).toContainText('720 × 1h');
  await page.getByLabel('Strategy name').fill('My strategy');
  await expect(page.locator('.equityValue')).toHaveCount(0);
  await expect(button(page, 'Simulated fills')).toBeDisabled();
  await button(page, 'Run backtest').click();
  await expect(page.locator('.model')).toContainText('My strategy');
  await button(page, 'Connect agent').click();
  await expect(page.locator('.agent')).toContainText('1h candles · 30D');
});

test('custom periods, failed loads, retry and cancellation', async ({ page }) => {
  await ready(page);
  await button(page, 'Custom backtest period').click();
  await page.getByLabel('Days', { exact: true }).fill('4');
  await button(page, 'Apply period').click();
  await expect(page.locator('.model')).toContainText('1152 × 5m');
  await button(page, 'Custom backtest period').click();
  await button(page, 'Dates').click();
  await page.getByLabel('From', { exact: true }).fill('2025-01-01');
  await page.getByLabel('Through', { exact: true }).fill('2025-01-31');
  await button(page, 'Apply period').click();
  await expect(page.locator('.rangeDialog [role=alert]')).toContainText('30 days');
  await page.getByLabel('Through', { exact: true }).fill('2025-01-02');
  await button(page, 'Apply period').click();
  await expect(page.locator('.model')).toContainText('576 × 5m');
  await expect(page.locator('.lastPrice')).toContainText('Historical close');
  await page.route(
    '**/v1/candles?**',
    (route) =>
      route.fulfill({
        contentType: 'application/x-ndjson',
        body: '{"error":"Provider unavailable"}\n',
      }),
    { times: 1 },
  );
  await button(page, '14D').click();
  await expect(page.locator('.chartError')).toContainText('Provider unavailable');
  await button(page, 'Retry').click();
  await expect(page.locator('.model')).toContainText('4032 × 5m');
  let unblock;
  const gate = new Promise((resolve) => {
    unblock = resolve;
  });
  await page.route(
    '**/v1/candles?**',
    async (route) => {
      await gate;
      await route.abort();
    },
    { times: 1 },
  );
  await button(page, '7D').click();
  await button(page, 'Cancel').click();
  unblock();
  await expect(button(page, '14D')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.model')).toContainText('4032 × 5m');
});

test.describe('phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  test('no horizontal overflow, mobile indicators and fill navigation', async ({ page }) => {
    await ready(page);
    await button(page, 'Indicators').tap();
    await button(page, 'EMA 9').tap();
    await button(page, 'Indicators').tap();
    await page.locator('.tabs button').nth(1).tap();
    await page.locator('.fills td button').first().tap();
    await expect(page.locator('.tradeCard.pinned')).toBeVisible();
    const info = await page.locator('.tradeCard').boundingBox();
    const plot = await page.locator('.plotHost').boundingBox();
    expect(info.y).toBeGreaterThanOrEqual(plot.y + plot.height - 1);
    for (const width of [320, 375, 414, 768]) {
      await page.setViewportSize({ width, height: 812 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  });

  test('long token names and small prices fit with a selected trade', async ({ page }) => {
    await page.route('**/v1/pools?**', (route) => route.fulfill({ json: { pools: [tinyPool] } }));
    await page.route('**/v1/candles?**', (route) =>
      route.fulfill({ json: { ...metadata, history: 'recent', candles: series('recent', 1e-11) } }),
    );
    await ready(page);
    await expect(page.locator('.marketButton .token')).toHaveText('🦊');
    await page.locator('.tabs button').nth(1).tap();
    await page.locator('.fills td button').first().tap();
    const card = page.locator('.tradeCard.pinned');
    await expect(card).toBeVisible();
    for (const width of [320, 375, 414]) {
      await page.setViewportSize({ width, height: 812 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await card.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBeTruthy();
    }
  });
});

test('mouse drag and wheel zoom pan through loaded candles without fetching', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => {
    if (request.url().includes('/v1/candles?')) requests.push(request.url());
  });
  await ready(page);
  const count = requests.length;
  const host = page.locator('.plotHost');
  const time = page.locator('.inspectTime');
  const frame = await host.boundingBox();
  const x = frame.x + 160,
    y = frame.y + 100;
  await page.mouse.move(x, y);
  const first = await time.textContent();
  await page.mouse.down();
  await page.mouse.move(x + 145, y, { steps: 12 });
  await page.mouse.up();
  await page.mouse.move(x, y);
  await expect(time).not.toHaveText(first);
  const dragged = await time.textContent();
  expect(dragged < first).toBeTruthy();
  await page.mouse.move(x + 200, y);
  await page.mouse.wheel(0, -240);
  // Wheel delivery is asynchronous. Inspect the same coordinate after the
  // browser has applied the change to the visible range.
  await expect
    .poll(async () => {
      await page.mouse.move(x + 10, y);
      await page.mouse.move(x, y);
      return time.textContent();
    })
    .not.toBe(dragged);
  await page.mouse.dblclick(x, y);
  await page.mouse.move(x + 10, y);
  await page.mouse.move(x, y);
  await expect(time).toHaveText(first);
  expect(requests).toHaveLength(count);
});

test.describe('touch gestures', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  test('press and drag inspects individual bars, pinch zooms and vertical swipes scroll the page', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Multi-touch injection uses the Chrome DevTools Protocol.');
    await ready(page);
    const client = await page.context().newCDPSession(page);
    const frame = await page.locator('.plotHost').boundingBox();
    const time = page.locator('.inspectTime');
    const x = frame.x + 115,
      y = frame.y + 100;
    const touch = (type, points) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      });
    const latest = await time.textContent();
    async function inspectedSpan() {
      await touch('touchStart', [[x, y]]);
      await expect(time).not.toHaveText(latest);
      const first = await time.textContent();
      await touch('touchMove', [[x + 60, y]]);
      await expect(time).not.toHaveText(first);
      const last = await time.textContent();
      await touch('touchEnd', []);
      await expect(time).toHaveText(latest);
      return Date.parse(last) - Date.parse(first);
    }
    const span = await inspectedSpan();
    expect(span).toBeGreaterThan(0);
    await button(page, 'Go to latest').tap();
    await touch('touchStart', [
      [x - 30, y],
      [x + 30, y],
    ]);
    for (let i = 1; i <= 8; i++)
      await touch('touchMove', [
        [x - 30 - i * 6, y],
        [x + 30 + i * 6, y],
      ]);
    await touch('touchEnd', []);
    expect(await page.evaluate(() => visualViewport.scale)).toBe(1);
    const zoomedSpan = await inspectedSpan();
    expect(zoomedSpan).toBeGreaterThan(0);
    expect(zoomedSpan).toBeLessThan(span);
    await button(page, 'Go to latest').tap();
    await touch('touchStart', [[x, y]]);
    for (let i = 1; i <= 6; i++) await touch('touchMove', [[x, y - i * 18]]);
    await touch('touchEnd', []);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  });
});

test('small token prices and short histories stay inspectable even without a backtest', async ({ page }) => {
  await ready(page);
  await page.route(
    '**/v1/candles?**',
    (route) =>
      route.fulfill({
        json: { ...metadata, history: '30d', partial: true, candles: series('recent', 1e-10).slice(-12) },
      }),
    { times: 1 },
  );
  await button(page, '30D').click();
  await expect(page.locator('.chartRange')).toContainText('Partial history');
  await expect(page.locator('.model')).toHaveCount(0);
  await expect(page.locator('.results')).toContainText('Only 12 complete 5m candles');
  await expect(page.locator('.barValues')).toContainText('e-9');
  await expect(button(page, 'Run backtest')).toBeDisabled();
  await expect(page.locator('.paneCaption.rsi')).toHaveCount(0);
  const latest = await page.locator('.inspectTime').textContent();
  await page.locator('.plotHost').hover({ position: { x: 360, y: 95 } });
  await expect(page.locator('.inspectTime')).not.toHaveText(latest);
  await button(page, 'Indicators').click();
  await expect(button(page, 'RSI 14 Needs 15 bars')).toBeDisabled();
  await expect(button(page, 'EMA 21 Needs 21 bars')).toBeDisabled();
  await page.keyboard.press('Escape');
  await button(page, 'Line chart').click();
  await expect(page.locator('.plotHost canvas').first()).toBeVisible();
  await button(page, 'Recent').click();
  await expect(page.locator('.model')).toContainText('999 × 5m');
  await expect(page.locator('.paneCaption.rsi')).toBeVisible();
});

test('one completed candle and empty responses keep the chart usable', async ({ page }) => {
  await ready(page);
  await page.route('**/v1/candles?**', (route) =>
    route.fulfill({
      json: { ...metadata, history: '7d', partial: true, candles: series('recent').slice(-1) },
    }),
  );
  await button(page, '7D').click();
  await expect(page.locator('.chartRange')).toHaveText(/1 bar$/);
  await expect(page.locator('.results')).toContainText('Only 1 complete 5m candle.');
  await expect(button(page, 'Run backtest')).toBeDisabled();
  await button(page, 'Fit history').click();
  await button(page, 'Go to latest').click();
  await page.route('**/v1/candles?**', (route) =>
    route.fulfill({ json: { ...metadata, history: '30d', partial: true, candles: [] } }),
  );
  await button(page, '30D').click();
  await expect(page.locator('.chartError')).toContainText('No completed candles');
  await expect(button(page, '7D')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.plotHost canvas').first()).toBeVisible();
});

test('chart studies use editable defaults, follow the interval and leave the run intact', async ({ page }) => {
  await ready(page);
  const stats = await page.locator('.stats').innerText();
  const add = async (query) => {
    await button(page, 'Indicators').click();
    await page.getByRole('searchbox', { name: 'Search indicators' }).fill(query);
    await page.locator('.studyList button[aria-label^="Add "]').first().click();
    await expect(page.locator('.indicatorOptions')).toBeHidden({ timeout: 15000 });
  };
  await add('Bollinger');
  const bands = page.locator('.priceLegend .studyLegend');
  await expect(bands).toContainText('BB 20 2');
  await expect(bands.locator('b')).toHaveCount(3);
  await button(page, 'Settings for BB 20 2').click();
  const length = page.getByRole('spinbutton', { name: 'Length', exact: true });
  await length.fill('0');
  await button(page, 'Apply').click();
  await expect(length).toBeVisible();
  await length.fill('5001');
  await button(page, 'Apply').click();
  await expect(length).toBeVisible();
  await length.fill('30');
  await page.locator('.studyDialog input[type=color]').first().fill('#225533');
  await button(page, 'Apply').click();
  await expect(bands).toContainText('BB 30 2');
  await expect(bands.locator('i').first()).toHaveCSS('background-color', 'rgb(34, 85, 51)');
  await add('macd');
  const macd = page.locator('.studyLegend.paneCaption').first();
  await expect(macd).toContainText('MACD 12 26 9');
  await page.setViewportSize({ width: 320, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.setViewportSize({ width: 1280, height: 720 });
  const last = await macd.innerText();
  await page.locator('.plotHost').hover({ position: { x: 170, y: 80 } });
  await expect(macd).not.toHaveText(last);
  await add('Average true range');
  await expect(page.locator('.studyLegend.paneCaption')).toHaveCount(2);
  await button(page, 'Remove MACD 12 26 9').click();
  await expect(macd).toContainText('ATR 14');
  expect(await page.locator('.stats').innerText()).toBe(stats);
  await button(page, '15m').click();
  await expect(bands).toContainText('BB 30 2');
  await expect(macd).toContainText('ATR 14');
  await button(page, 'Indicators').click();
  await button(page, 'Use strategy defaults').click();
  await expect(page.locator('.studyLegend')).toHaveCount(0);
  await expect(page.locator('.paneCaption.rsi')).toBeVisible();
});
