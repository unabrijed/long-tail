import { introduction } from '../guide/content';
import { absolute, guide, studio } from '../site';

export const dynamic = 'force-static';

export function GET() {
  const index = [
    '# Bonsai',
    '',
    '> ' + introduction,
    '',
    'CoinGecko supplies Solana pool data. The public MCP demo is read-only. Historical benchmarks and live paper rankings are simulated. Automated copies use virtual balances. Only a user in a connected wallet can approve a real Jupiter swap. No agent has wallet access.',
    '',
    '## Public resources',
    '',
    '- [Try the agent](' + absolute('/#agent') + ')',
    '- [Solana strategy studio](' + absolute(studio.path) + ')',
    '- [Trader strategies](' + absolute('/#traders') + ')',
    '- [Leaderboard methodology](' + absolute('/guide#ranking') + ')',
    '- [Live paper rankings](' + absolute('/#live') + ')',
    '- [Copying simulated fills](' + absolute('/guide#copy') + ')',
    '- [Login and account recovery](' + absolute('/guide#recovery') + ')',
    '- [Wallet-approved swaps](' + absolute('/guide#swaps') + ')',
    '- [Backtesting and paper trading guide](' + absolute(guide.path) + ')',
    '- [Full guide in Markdown](' + absolute(guide.markdown) + ')',
    '',
  ];
  return new Response(index.join('\n'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });
}
