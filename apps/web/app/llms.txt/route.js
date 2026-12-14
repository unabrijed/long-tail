import { introduction } from '../guide/content';
import { markdownResponse } from '../markdown';
import { absolute, agents, guide, studio } from '../site';

export const dynamic = 'force-static';

export function GET() {
  const index = [
    '# Bonsai',
    '',
    '> ' + introduction,
    '',
    'The public MCP demo is read-only and needs no credentials. Every real Jupiter swap requires a separate wallet signature. Agents cannot access wallets.',
    '',
    '## Markdown guides',
    '',
    '- [Full backtesting and paper trading guide](' + absolute(guide.markdown) + ')',
    '- [Public MCP setup, tool calls and verification](' + absolute(agents.markdown) + ')',
    '',
    '## Answers and sources',
    '',
    '- [Solana backtesting guide](' + absolute(guide.path) + ')',
    '- [Claude Code and Codex setup](' + absolute(agents.path) + ')',
    '- [Verifying the candle data](' + absolute('/agents#verify') + ')',
    '- [History and data limits](' + absolute('/guide#history') + ')',
    '- [Simulated fees and fills](' + absolute('/guide#fills') + ')',
    '- [Net P&L and maximum drawdown](' + absolute('/guide#results') + ')',
    '- [Leaderboard methodology](' + absolute('/guide#ranking') + ')',
    '- [Copying simulated fills](' + absolute('/guide#copy') + ')',
    '- [Login and account recovery](' + absolute('/guide#recovery') + ')',
    '- [Wallet-approved swaps](' + absolute('/guide#swaps') + ')',
    '',
    '## Interactive tools (JavaScript required)',
    '',
    '- [Try the agent](' + absolute('/#agent') + ')',
    '- [Solana strategy studio](' + absolute(studio.path) + ')',
    '- [Trader strategies](' + absolute('/#traders') + ')',
    '- [Live paper rankings](' + absolute('/#live') + ')',
  ];
  return markdownResponse(index.join('\n'));
}
