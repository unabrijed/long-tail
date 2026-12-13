import { introduction } from '../guide/content';
import { absolute, guide, studio } from '../site';

export const dynamic = 'force-static';

export function GET() {
  const index = [
    '# Bonsai',
    '',
    '> ' + introduction,
    '',
    'Market data comes from CoinGecko. Results are simulations. Paper bots and MCP connections require workspace access.',
    '',
    '## Public resources',
    '',
    '- [Solana strategy studio](' + absolute(studio.path) + ')',
    '- [Backtesting and paper trading guide](' + absolute(guide.path) + ')',
    '- [Full guide in Markdown](' + absolute(guide.markdown) + ')',
    '',
  ];
  return new Response(index.join('\n'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
}
