import { defaultMarket, demoHistory, template } from '@tailsmith/core';
import { demoPrompt } from '../mcp';
import { absolute } from '../site';

const endpoint = absolute('/api/mcp/demo');
const [start, end] = demoHistory.split('..');

export const introduction =
  'Bonsai’s public Model Context Protocol (MCP) demo lets Claude Code and Codex compare two Solana backtests on the same CoinGecko candles. The demo is read-only. You can run it without a Bonsai account, API key or wallet.';

export const questions = [
  {
    id: 'connect',
    topic: 'Connect a client',
    question: 'How do I connect Claude Code or Codex to Bonsai?',
    answer:
      'Run the command for your client, then start a new session. Both commands register the same public Streamable HTTP endpoint. Leave authentication empty.',
    code: `codex mcp add bonsai_demo --url ${endpoint}\n\nclaude mcp add --transport http bonsai_demo ${endpoint}`,
  },
  {
    id: 'prompt',
    topic: 'Example prompt',
    question: 'What should I ask the agent?',
    answer: demoPrompt,
  },
  {
    id: 'tools',
    topic: 'Tools and arguments',
    question: 'Which tools does the public demo expose?',
    answer: `Only get_context and backtest_strategy. Read the context first. The demo runs ${template.name} on the ${defaultMarket.name} pool on ${defaultMarket.dex} from ${start} through ${end} UTC. Run the backtest once per interval. Each line below gives the parameters for one MCP tools/call request.`,
    code: [
      '{"name":"get_context","arguments":{}}',
      '{"name":"backtest_strategy","arguments":{"timeframe":"5m"}}',
      '{"name":"backtest_strategy","arguments":{"timeframe":"15m"}}',
    ].join('\n'),
    link: {
      label: 'View the pool on GeckoTerminal',
      href: 'https://www.geckoterminal.com/solana/pools/' + defaultMarket.address,
    },
  },
  {
    id: 'verify',
    topic: 'Check the data',
    question: 'How do I know both runs used the same candles?',
    answer: [
      'Check that context.pool and context.history match the target returned by get_context. Both runs should have 2,016 five-minute input candles and report context.partial as false.',
      'Compare context.inputSha256 across runs. If either hash is missing, the hashes differ or a run is incomplete, report the problem and skip the comparison.',
      'Expect 2,016 bars at 5m and 672 at 15m. Open the public demo and select Run comparison, then Inspect evidence to check the source hash and the latest fill in your browser.',
    ],
  },
  {
    id: 'report',
    topic: 'Explain the results',
    question: 'What should a backtest comparison include?',
    answer: [
      'Label both runs as historical simulations. Cite the CoinGecko data source, context.poolUrl, the UTC dates and the candle interval. Include the source hash so another reader can check the inputs.',
      'Report summary.netPnl in USD and summary.maxDrawdown as a percentage. Net P&L includes fees and the closing value of open positions. Lower drawdown can still come with a larger loss.',
      'Use lastExecution to explain the signal, next opening price, simulated fill price and fee. If it is null, the run had no fills. Simulations cannot predict future returns.',
    ],
    link: { label: 'How Bonsai calculates simulated fills', href: '/guide#fills' },
  },
  {
    id: 'access',
    topic: 'Access limits',
    question: 'Can the demo use my own strategy or trade for me?',
    answer:
      'No. The public tools only replay the fixed example. They cannot access accounts, bots or wallets. To test your own rules, use Studio or set up a private connection from Agent → My workspace. Never send credentials to the public demo. Real swaps always require a separate wallet approval.',
  },
];
