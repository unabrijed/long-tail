import { test, expect } from 'playwright/test';

const origin = new URL(process.env.SITE_URL || 'https://tradebonsai.vercel.app');
const absolute = (path) => new URL(path, origin).href;
const preview =
  process.env.BONSAI_REVIEW_BUILD === '1' ||
  Boolean(process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production');
const guides = [
  ['/guide', '/llms-full.txt', 'Fees and fills', '#fills'],
  ['/agents', '/agents.md', 'Check the data', '#verify'],
];

// Crawlers should get complete HTML without hydrating React or calling the market API.
test.use({ javaScriptEnabled: false, userAgent: 'Twitterbot/1.0' });

async function png(request, path, width, height) {
  const response = await request.get(path);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('image/png');
  const bytes = await response.body();
  expect(bytes.toString('hex', 0, 8)).toBe('89504e470d0a1a0a');
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([width, height]);
}

for (const [path, image] of [
  ['/', '/studio-preview.png'],
  ['/guide', '/guide-preview.png'],
  ['/agents', '/studio-preview.png'],
]) {
  test(path + ' has canonical metadata and a ready-to-share preview', async ({ page, request }) => {
    const response = await page.goto(path + '?utm_source=test');
    expect(response.status()).toBe(200);
    const title = await page.title();
    const meta = (key) => page.locator(`head meta:is([name="${key}"], [property="${key}"])`);
    const description = await meta('description').getAttribute('content');
    expect(title).toContain('Bonsai');
    expect(title).toContain('Solana');
    expect(description).toContain(path === '/' ? 'CoinGecko' : 'SOL/USDC');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(meta('color-scheme')).toHaveAttribute('content', 'light');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toBeVisible();
    await expect(meta('robots')).toHaveAttribute('content', preview ? /noindex, nofollow/ : /^index, follow/);
    for (const [name, value] of [
      ['google-site-verification', process.env.GOOGLE_SITE_VERIFICATION],
      ['msvalidate.01', process.env.BING_SITE_VERIFICATION],
    ]) {
      if (path === '/' && !preview && value?.trim()) {
        await expect(meta(name)).toHaveAttribute('content', value.trim());
      } else {
        await expect(meta(name)).toHaveCount(0);
      }
    }
    const canonical = await page.locator('head link[rel="canonical"]').getAttribute('href');
    expect(new URL(canonical).href).toBe(absolute(path));
    await expect(meta('og:url')).toHaveAttribute('content', canonical);
    await expect(meta('og:image:width')).toHaveAttribute('content', '1200');
    await expect(meta('og:image:height')).toHaveAttribute('content', '630');
    await expect(meta('twitter:card')).toHaveAttribute('content', 'summary_large_image');
    for (const prefix of ['og', 'twitter']) {
      await expect(meta(prefix + ':title')).toHaveAttribute('content', title);
      await expect(meta(prefix + ':description')).toHaveAttribute('content', description);
      await expect(meta(prefix + ':image')).toHaveAttribute('content', absolute(image));
      await expect(meta(prefix + ':image:alt')).toHaveAttribute('content', /Bonsai/);
    }
    await png(request, image, 1200, 630);
    const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(schema['@context']).toBe('https://schema.org');
    const types = schema['@graph'].map((item) => item['@type']);
    expect(types).toEqual(['WebSite', 'WebApplication', path === '/' ? 'WebPage' : 'FAQPage']);
    expect(schema['@graph'].at(-1)).toMatchObject({ url: absolute(path), name: title, description });
    await expect(page.locator('link[rel="describedby"]')).toHaveAttribute('href', '/llms.txt');
    if (path === '/') {
      await expect(page.locator('a[href="/guide"]')).toBeVisible();
      await expect(page.locator('a[href="/agents"]')).toBeVisible();
      await expect(page.getByText(/Enable JavaScript/)).toBeVisible();
      await expect(page.locator('.studio')).toBeHidden();
    }
  });
}

async function readMarkdown(request, path, canonical) {
  const response = await request.get(path);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/markdown');
  expect(response.headers()['x-robots-tag']).toBe('noindex');
  if (canonical) expect(response.headers().link).toBe('<' + absolute(canonical) + '>; rel="canonical"');
  const text = await response.text();
  expect(text).toMatch(/^# Bonsai/);
  return text;
}

for (const [path, file, topic, fragment] of guides) {
  test(path + ' answers, markup and Markdown agree without JavaScript', async ({ page, request }) => {
    await page.goto(path);
    await expect(page.locator('link[type="text/markdown"][rel="alternate"]')).toHaveAttribute(
      'href',
      absolute(file),
    );
    const markdown = await readMarkdown(request, file, path);
    const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    const faq = schema['@graph'].find((item) => item['@type'] === 'FAQPage');
    expect(faq.encoding.contentUrl).toBe(absolute(file));
    expect(faq.breadcrumb.itemListElement.map(({ item }) => item)).toEqual([absolute('/'), absolute(path)]);
    expect(faq.mainEntity.length).toBeGreaterThan(0);
    await expect(page.locator('article section')).toHaveCount(faq.mainEntity.length);
    for (const { url, name, acceptedAnswer } of faq.mainEntity) {
      const section = page.locator(new URL(url).hash);
      await expect(section.locator('h2')).toHaveText(name);
      const answer = await section.locator('p, li, pre').allTextContents();
      expect(answer.join(' ')).toBe(acceptedAnswer.text);
      expect(markdown).toContain('## ' + name + '\n\n');
      expect(markdown).toContain('[Source](' + url + ')');
      for (const line of answer) expect(markdown).toContain(line);
    }
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 812 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.getByRole('link', { name: topic }).click();
    await expect(page.locator(fragment + ' h2')).toBeInViewport();
  });
}

test('the LLM index links to public answers, Markdown and interactive tools', async ({ page, request }) => {
  const index = await readMarkdown(request, '/llms.txt');
  const urls = [...index.matchAll(/^- \[.+?\]\((.+?)\)/gm)].map((match) => new URL(match[1]));
  const paths = ['/', '/agents', '/agents.md', '/guide', '/llms-full.txt'];
  expect(new Set(urls.map((url) => url.pathname))).toEqual(new Set(paths));
  for (const url of urls) expect(url.origin).toBe(origin.origin);
  for (const [path] of guides) {
    await page.goto(path);
    for (const { hash } of urls.filter((url) => url.pathname === path && url.hash)) {
      await expect(page.locator(hash + ' h2')).toBeVisible();
    }
  }
});

test('the public agent file describes the fixed demo in every casing', async ({ request }) => {
  const markdown = await readMarkdown(request, '/agents.md', '/agents');
  for (const alias of ['/Agents.md', '/AGENTS.md']) {
    expect(await readMarkdown(request, alias, '/agents')).toBe(markdown);
  }
  expect(markdown).toContain(absolute('/api/mcp/demo'));
  expect(markdown).toContain('context.inputSha256');
  expect(markdown).not.toMatch(/TEST_DATABASE_URL|BONSAI_AGENT_TOKEN|Bearer /);
  const calls = markdown.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line));
  expect(calls).toEqual([
    { name: 'get_context', arguments: {} },
    { name: 'backtest_strategy', arguments: { timeframe: '5m' } },
    { name: 'backtest_strategy', arguments: { timeframe: '15m' } },
  ]);
});

test('robots and the sitemap reference only the public site', async ({ page, request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');
  const rules = await robots.text();
  expect(rules).toMatch(/User-agent: \*\s+Allow: \/\s/i);
  expect(rules).toContain('Disallow: /api/');
  expect(rules).toContain('Disallow: /api$');
  if (preview) expect(rules).not.toContain('Sitemap:');
  else expect(rules).toContain('Sitemap: ' + absolute('/sitemap.xml'));
  const xml = await request.get('/sitemap.xml');
  expect(xml.status()).toBe(200);
  expect(xml.headers()['content-type']).toContain('application/xml');
  const sitemap = await page.evaluate((text) => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    return {
      namespace: doc.documentElement.namespaceURI,
      locations: [...doc.querySelectorAll('urlset > url > loc')].map((item) => item.textContent),
    };
  }, await xml.text());
  expect(sitemap.namespace).toBe('http://www.sitemaps.org/schemas/sitemap/0.9');
  expect(sitemap.locations).toEqual([absolute('/'), absolute('/guide'), absolute('/agents')]);
});

test('browser and install icons resolve at their advertised sizes', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.headers()['content-type']).toContain('application/manifest+json');
  const data = await manifest.json();
  expect(data).toMatchObject({ start_url: '/', short_name: 'Bonsai' });
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', data.theme_color);
  expect(data.icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of data.icons) {
    await png(request, icon.src, ...icon.sizes.split('x').map(Number));
  }
  await png(request, await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'), 180, 180);
  const icon = await request.get('/favicon.ico');
  expect((await icon.body()).toString('hex', 0, 6)).toBe('000001000300');
});
