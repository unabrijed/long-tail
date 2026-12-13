import { introduction } from '../guide/content';
import { absolute, guide, studio } from '../site';

export const dynamic = 'force-static';

export function GET() {
  const index = [
    '# Bonsai',
    '',
    '> ' + introduction,
    '',
    'CoinGecko supplies Solana pool data. The public MCP demo is read-only. Accounts can save private runs, publish strategies, connect agents and manage paper bots. Rankings use historical simulations.',
    '',
    '## Public resources',
    '',
    '- [Try the agent](' + absolute('/#agent') + ')',
    '- [Solana strategy studio](' + absolute(studio.path) + ')',
    '- [Trader strategies](' + absolute('/#traders') + ')',
    '- [Leaderboard methodology](' + absolute('/guide#ranking') + ')',
    '- [Backtesting and paper trading guide](' + absolute(guide.path) + ')',
    '- [Full guide in Markdown](' + absolute(guide.markdown) + ')',
    '',
  ];
  return new Response(index.join('\n'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
}
