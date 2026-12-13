// Use the public origin even when rendering on a branch or deployment URL.
export const site = new URL(process.env.SITE_URL || 'https://tailsmith.vercel.app');
if (
  !['http:', 'https:'].includes(site.protocol) ||
  site.username ||
  site.password ||
  site.pathname !== '/' ||
  site.search ||
  site.hash
) {
  throw Error('SITE_URL must be an HTTP(S) origin without credentials, a path, query or fragment.');
}

export const absolute = (path) => new URL(path, site).href;
export const preview = Boolean(process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production');
export const themeColor = '#151916';

export const studio = {
  path: '/',
  title: 'Bonsai – Solana Strategy Backtesting & Paper Trading',
  description:
    'Backtest Solana strategies on up to 30 days of CoinGecko pool data. Inspect simulated fills, run paper bots and connect Claude Code or Codex through MCP.',
  image: '/studio-preview.png',
  alt: 'Bonsai for Solana strategy backtesting and paper trading, above a mountain landscape.',
};

export const guide = {
  path: '/guide',
  markdown: '/llms-full.txt',
  title: 'Solana Backtesting & Paper Trading Guide | Bonsai',
  description:
    'Run a SOL/USDC backtest in Bonsai. Learn how candles, fees and slippage affect fills, how paper bots work and how to connect an MCP agent.',
  image: '/guide-preview.png',
  alt: 'The Bonsai guide to backtesting a Solana strategy, above a mountain landscape.',
};

export function pageMetadata({ path, title, description, image, alt, markdown }) {
  const url = absolute(path);
  const images = [{ url: absolute(image), width: 1200, height: 630, type: 'image/png', alt }];
  return {
    title,
    description,
    alternates: { canonical: url, types: markdown ? { 'text/markdown': absolute(markdown) } : undefined },
    robots: preview
      ? { index: false, follow: false }
      : { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
    openGraph: { type: 'website', siteName: 'Bonsai', locale: 'en_US', url, title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}
