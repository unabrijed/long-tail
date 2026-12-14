// Use the public origin even when rendering on a branch or deployment URL.
export const site = new URL(process.env.SITE_URL || 'https://tradebonsai.vercel.app');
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
export const preview =
  process.env.BONSAI_REVIEW_BUILD === '1' ||
  Boolean(process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production');
export const themeColor = '#151916';

export const studio = {
  path: '/',
  title: 'Bonsai – Solana Backtesting, Paper Trading & AI Agents',
  description:
    'Backtest Solana strategies on CoinGecko data, copy paper trades and check results with Claude Code or Codex. Real Jupiter swaps require wallet approval.',
  image: '/studio-preview.png',
  alt: 'Bonsai for Solana backtesting with AI agents, above a mountain landscape.',
};

export const guide = {
  path: '/guide',
  markdown: '/llms-full.txt',
  heading: 'Solana backtesting guide',
  title: 'Solana Backtesting, Paper Trading & Swap Guide | Bonsai',
  description:
    'Run a SOL/USDC backtest, check fees and drawdown, and compare paper trading results. Learn how simulated copies and wallet-approved Jupiter swaps work.',
  image: '/guide-preview.png',
  alt: 'The Bonsai guide to backtesting a Solana strategy, above a mountain landscape.',
};

export const agents = {
  path: '/agents',
  markdown: '/agents.md',
  heading: 'Solana backtesting with MCP',
  title: 'Solana Backtesting with MCP for Claude Code & Codex | Bonsai',
  description:
    'Connect Claude Code or Codex to the read-only Bonsai MCP demo. Compare 5m and 15m SOL/USDC backtests and verify both runs used the same CoinGecko candles.',
  image: studio.image,
  alt: studio.alt,
};

export const publicPages = [studio, guide, agents];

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
