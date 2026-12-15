import { test, expect } from 'playwright/test';
import { defaultMarket, demoHistory, template, backtest, candlesAt } from '@tailsmith/core';

const target = { pool: defaultMarket.address, history: demoHistory, strategy: template };
const candles = Array.from({ length: 2016 }, (_, i) => {
  const price = 20 + Math.sin(i / 12);
  return [Date.parse('2026-12-01T00:00:00Z') / 1000 + i * 300, price, price + 1, price - 1, price, 30];
});
const data = { pool: target.pool, timeframe: '5m', history: demoHistory, candles };
const button = (page, name) => page.getByRole('button', { name, exact: true });

test('public demo uses only the fixed tools and verifies both runs before displaying results', async ({
  page,
}) => {
  const calls = [];
  let mismatch = false;
  await page.route('**/mcp/demo', async (route) => {
    const request = route.request();
    expect(request.headers().authorization).toBeUndefined();
    const { id, method, params } = request.postDataJSON();
    if (method === 'notifications/initialized') return route.fulfill({ status: 202 });
    if (method === 'initialize') return route.fulfill({ json: { jsonrpc: '2.0', id, result: {} } });
    expect(method).toBe('tools/call');
    calls.push(params);
    let output = { target };
    if (params.name === 'backtest_strategy') {
      const { timeframe } = params.arguments;
      const bars = candlesAt(candles, timeframe);
      const { summary, assumptions, fills } = backtest(template, bars);
      output = {
        context: {
          pool: target.pool,
          history: demoHistory,
          timeframe,
          candleCount: bars.length,
          inputCandleCount: candles.length,
          inputSha256: mismatch && timeframe === '15m' ? 'changed' : 'same',
          fetchedAt: '2026-12-13T18:00:00Z',
          poolUrl: 'https://www.geckoterminal.com/solana/pools/' + target.pool,
        },
        assumptions,
        summary,
        fillCount: fills.length,
        totalFeesUsd: fills.reduce((total, f) => total + f.fee, 0),
      };
    }
    return route.fulfill({
      json: { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(output) }] } },
    });
  });
  await page.goto('/#agent');
  await expect(page.getByRole('heading', { name: 'Try the agent' })).toBeVisible();
  await expect(page.getByLabel('Workspace API token')).toHaveCount(0);
  await expect(page.locator('pre')).toContainText('mcp_servers.bonsai_demo');
  await expect(page.locator('pre')).not.toContainText('bearer');
  await button(page, 'Claude Code').click();
  const config = JSON.parse(await page.locator('pre').innerText()).mcpServers.bonsai_demo;
  expect(config).toEqual({ type: 'http', url: expect.stringMatching(/\/mcp\/demo$/) });
  await button(page, 'Run comparison').click();
  const table = page.getByRole('table', { name: 'Interval comparison' });
  await expect(table).toContainText('2,016');
  await expect(table).toContainText('672');
  expect(calls).toEqual([
    { name: 'get_context', arguments: {} },
    { name: 'backtest_strategy', arguments: { timeframe: '5m' } },
    { name: 'backtest_strategy', arguments: { timeframe: '15m' } },
  ]);
  await expect(page.getByRole('link', { name: 'Open 15m in Studio' })).toHaveAttribute('href', '/#demo-15m');
  await page.getByText('Inspect evidence').click();
  await expect(page.locator('.demoReport code')).toHaveText('same');
  mismatch = true;
  await button(page, 'Run again').click();
  await expect(page.locator('.demo [role=alert]')).toContainText('Showing the previous comparison');
  await expect(page.locator('.demoReport code')).toHaveText('same');
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('direct links replay the full UTC week and refuse the wrong history or pool', async ({ page }) => {
  await page.route('**/v1/pools?**', (route) => route.fulfill({ json: { pools: [] } }));
  let wrongPool = false;
  await page.route('**/v1/candles?**', (route) => {
    const history = new URL(route.request().url()).searchParams.get('history');
    if (history === '7d') return route.fulfill({ json: data });
    const result = wrongPool ? { ...data, pool: 'X'.repeat(44) } : data;
    return route.fulfill({ contentType: 'application/x-ndjson', body: JSON.stringify(result) + '\n' });
  });
  await page.goto('/#demo-15m');
  const model = page.locator('.model');
  await expect(model).toContainText('672 × 15m');
  await page.getByRole('link', { name: 'Try the agent' }).click();
  await expect(button(page, 'Run comparison')).toBeVisible();
  await page.goto('/#demo-5m');
  await expect(model).toContainText('2016 × 5m');
  await button(page, '7D').click();
  await expect(page.locator('.chartError')).toContainText('different market or period');
  await expect(model).toContainText('2016 × 5m');
  wrongPool = true;
  await button(page, 'Refresh market').click();
  await expect(page.locator('.chartError')).toContainText('different market or period');
  await expect(model).toContainText('2016 × 5m');
  await button(page, 'Fullscreen').click();
  await expect(page.locator('.expandedChart .dataCredit')).toBeVisible();
});

test('guided demo tests one change, traces the latest buy and transfers the run without fetching again', async ({
  page,
}) => {
  const requests = [];
  await page.route('**/v1/candles?**', (route) => {
    requests.push(new URL(route.request().url()).searchParams.get('history'));
    return route.fulfill({ json: { ...data, inputSha256: 'same' } });
  });
  await page.goto('/#demo');
  await expect(page.locator('.guided canvas').first()).toBeVisible();
  await button(page, 'Run baseline').click();
  const table = page.getByRole('table', { name: 'Backtest results' });
  const bars = candlesAt(candles, '15m');
  const edited = structuredClone(template);
  edited.entry.all[0].value = 35;
  const run = backtest(edited, bars);
  const usd = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  await expect(table).toContainText(usd(backtest(template, bars).summary.netPnl));
  await button(page, '35').click();
  await button(page, 'Compare runs').click();
  await expect(table).toContainText('RSI < 35');
  await expect(table).toContainText(usd(run.summary.netPnl));
  await button(page, 'Show buy on chart').click();
  const buy = run.fills.findLast((fill) => fill.side === 'buy');
  const time = new Date(buy.time * 1000).toISOString().slice(0, 16).replace('T', ' ');
  await expect(page.locator('.tradeCard.pinned')).toContainText(time);
  await button(page, 'Try another threshold').click();
  await expect(page.locator('.tradeCard.pinned')).toHaveCount(0);
  await button(page, 'Compare runs').click();
  await button(page, 'Open in Studio').click();
  await expect(page.getByLabel('Entry 1 value')).toHaveValue('35');
  await expect(page.locator('.model')).toContainText('672 × 15m');
  await expect(page.locator('.stats')).toContainText(usd(run.summary.netPnl));
  expect(requests).toEqual([demoHistory]);
});

test('practice mode is explicit, resettable and isolated from the Studio draft', async ({ page }) => {
  await page.route('**/v1/pools?**', (route) => route.fulfill({ json: { pools: [] } }));
  await page.route('**/v1/candles?**', (route) => {
    const history = new URL(route.request().url()).searchParams.get('history');
    return route.fulfill({ json: { ...data, history, candles: candles.slice(1) } });
  });
  await page.goto('/');
  await page.getByLabel('Order size').fill('127');
  await page.getByRole('link', { name: 'Guided demo' }).click();
  await expect(page.getByRole('heading', { name: /complete week/ })).toBeVisible();
  await button(page, 'Use practice data').click();
  await expect(page.getByText(/Generated prices/)).toBeVisible();
  await button(page, 'Run baseline').click();
  await button(page, 'Compare runs').click();
  await expect(button(page, 'Open in Studio')).toHaveCount(0);
  for (const width of [1280, 841, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await button(page, 'Show buy on chart').click();
  await expect(page.locator('.tradeCard.pinned')).toBeVisible();
  await button(page, 'Try another threshold').click();
  await button(page, '20').click();
  await button(page, 'Compare runs').click();
  await expect(page.getByText(/No buys filled/)).toBeVisible();
  await expect(button(page, 'Show buy on chart')).toHaveCount(0);
  await button(page, 'Start over').click();
  await expect(button(page, 'Run baseline')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Backtest results' })).toHaveCount(0);
  await button(page, 'Exit demo').click();
  await expect(page.getByLabel('Order size')).toHaveValue('127');
});
