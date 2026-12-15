import { chromium } from 'playwright';
import { mkdir, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const origin = process.env.BONSAI_DEMO_URL || 'http://127.0.0.1:3162';
const out = new URL('./assets/screen/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1600, height: 900 },
  deviceScaleFactor: 1,
  recordVideo: { dir: fileURLToPath(out), size: { width: 1600, height: 900 } },
});
const page = await context.newPage();
const button = (name) => page.getByRole('button', { name, exact: true });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  await page.goto(origin + '/#demo');
  await page.locator('.guided .plotHost canvas').first().waitFor({ timeout: 30000 });
  await page.getByText(/672 × 15m/).waitFor({ timeout: 30000 });
  await pause(900);
  await page.screenshot({ path: fileURLToPath(new URL('01-start.png', out)) });

  await button('Run baseline').click();
  await page.getByRole('table', { name: 'Backtest results' }).waitFor();
  await pause(1200);
  await page.screenshot({ path: fileURLToPath(new URL('02-baseline.png', out)) });

  await button('40').click();
  await button('Compare runs').click();
  await page.getByText('$10.08 lower').waitFor({ timeout: 5000 }).catch(() => {});
  await pause(1200);
  await page.screenshot({ path: fileURLToPath(new URL('03-compare.png', out)) });

  await button('Show buy on chart').click();
  await page.locator('.tradeCard.pinned').waitFor();
  await pause(1200);
  await page.screenshot({ path: fileURLToPath(new URL('04-fill.png', out)) });

  await button('Open in Studio').click();
  await page.getByLabel('Entry 1 value').waitFor();
  await pause(1200);
  await page.screenshot({ path: fileURLToPath(new URL('05-studio.png', out)) });
} finally {
  await context.close();
  await browser.close();
  const sourceVideo = await page.video().path();
  await rename(sourceVideo, fileURLToPath(new URL('walkthrough-source.webm', out)));
}
