import { introduction } from '../guide/content';
import { absolute, guide, studio } from '../site';

export const dynamic = 'force-static';

export function GET() {
  const index = [
    '# Bonsai',
    '',
    '> ' + introduction,
    '',
    'CoinGecko supplies the Solana pool data. The public MCP demo is read-only. Custom agent connections and paper bots require workspace access. Results are simulations.',
    '',
    '## Public resources',
    '',
    '- [Try the agent](' + absolute('/#agent') + ')',
    '- [Solana strategy studio](' + absolute(studio.path) + ')',
    '- [Backtesting and paper trading guide](' + absolute(guide.path) + ')',
    '- [Full guide in Markdown](' + absolute(guide.markdown) + ')',
    '',
  ];
  return new Response(index.join('\n'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
}
