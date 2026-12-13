// Render the site's own SVG artwork and font offline. Only needed when the brand changes.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const asset = (file) => new URL('../apps/web/public/' + file, import.meta.url);
const data = async (file, type) => 'data:' + type + ';base64,' + (await readFile(file)).toString('base64');
const logo = await data(asset('bonsai.svg'), 'image/svg+xml');
const ridge = await data(asset('ridge.svg'), 'image/svg+xml');
const font = await data(
  new URL(import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')),
  'font/woff2',
);

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true });
  async function render(width, height, html) {
    await page.setViewportSize({ width, height });
    await page.setContent('<!doctype html><style>body{margin:0;background:#151916}</style>' + html);
    await page.evaluate(() => document.fonts.ready);
    return page.screenshot({ type: 'png' });
  }

  for (const [name, first, second] of [
    ['studio', 'Solana backtesting', '& paper trading'],
    ['guide', 'How to backtest', 'a Solana strategy'],
  ]) {
    const card = await render(
      1200,
      630,
      `
      <style>
        @font-face {font-family:Inter;src:url(${font});font-weight:100 900}
        body {padding:70px 80px;color:#f4f2e7;background:
          url(${ridge}) right -157px bottom / auto 332px no-repeat,
          radial-gradient(ellipse at 70% 74%,#324f40,transparent 60%),#101914;
          box-sizing:border-box;height:100vh}
        div {display:flex;align-items:center;gap:16px;font:600 52px Georgia,serif;letter-spacing:-2.5px}
        h1 {font:600 78px/1.08 Inter;letter-spacing:-4px;margin:46px 0 0}
        span {color:#9cdeb2}
      </style>
      <div><img src="${logo}" width="62" height="62">Bonsai</div>
      <h1>${first}<br><span>${second}</span></h1>
    `,
    );
    await writeFile(asset(name + '-preview.png'), card);
  }

  const icon = (size, scale) =>
    render(size, size, `<img src="${logo}" style="position:absolute;inset:0;margin:auto;width:${scale}%">`);
  for (const [file, size, scale] of [
    ['apple-touch-icon', 180, 78],
    ['icon-192', 192, 80],
    ['icon-512', 512, 80],
    ['maskable-512', 512, 64],
  ]) {
    await writeFile(asset(file + '.png'), await icon(size, scale));
  }

  // ICO directory followed by one PNG per size.
  const sizes = [16, 32, 48];
  const directory = Buffer.alloc(6 + 16 * sizes.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(sizes.length, 4);
  const parts = [directory];
  let offset = directory.length;
  for (const [index, size] of sizes.entries()) {
    const png = await icon(size, 94);
    const entry = 6 + 16 * index;
    directory.set([size, size, 0, 0, 1, 0, 32, 0], entry);
    directory.writeUInt32LE(png.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    parts.push(png);
    offset += png.length;
  }
  await writeFile(asset('favicon.ico'), Buffer.concat(parts));
} finally {
  await browser.close();
}
