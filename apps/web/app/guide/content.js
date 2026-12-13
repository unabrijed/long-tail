// The public guide, its structured answers and the Markdown edition share this copy.
export const introduction =
  'Bonsai lets you test trading rules on Solana liquidity pools with $10,000 in virtual cash. Explore trader strategies, save a private copy or connect Claude Code or Codex to the public MCP demo. Bonsai never signs swaps or moves real funds.';

export const questions = [
  {
    id: 'demo',
    topic: 'Try the agent',
    question: 'How can I check an AI agent’s Solana backtest?',
    answer: [
      'Open Agent and select Public demo. Copy the MCP configuration for Claude Code or Codex and the research prompt. The demo needs no Bonsai token or API key.',
      'Ask the agent to compare RSI recovery over December 1–7, 2026 UTC on the Orca SOL/USDC pool. Both runs use the same CoinGecko five-minute candles. The 15-minute run combines each group of three.',
      'Select Run comparison to call the same tools in your browser. Check the drawdown, net P&L and source hash. Select 5m or 15m to inspect that run in Studio. The browser shows the calculations and your AI client supplies the interpretation.',
    ],
  },
  {
    id: 'start',
    topic: 'Your first backtest',
    question: 'How do I backtest SOL/USDC in Bonsai?',
    answer: [
      'Open Studio with SOL/USDC on Orca, or search by ticker, pair or pool address. If tokens share a symbol, check the mint in Market details.',
      'Choose 7D and 15m for a week of 15-minute candles. Start with RSI recovery or change the order size, exposure limit and rules in Builder.',
      'Select Run backtest. Compare net profit or loss with maximum drawdown in Performance. Open Fills and select a trade to locate it on the chart.',
      'Open Decisions to see the latest 50 signals and the conditions behind them. Change one rule and rerun over the same dates to compare results.',
    ],
  },
  {
    id: 'history',
    topic: 'Market data',
    question: 'How much Solana history can I test?',
    answer:
      'Choose up to 30 rolling days or an inclusive UTC date range of up to 30 days. Recent loads up to 1,000 five-minute candles from the CoinGecko API. A new pool may have less history. Check the dates and bar count before comparing runs. Zooming changes the view only.',
  },
  {
    id: 'candles',
    topic: 'Candle intervals',
    question: 'Why are there fewer candles than I expected?',
    answer:
      'Bonsai uses completed five-minute candles. It builds 15-minute and one-hour candles only from complete groups aligned to UTC. Gaps and unfinished periods can reduce the count. A backtest needs 16 candles, and a 21-period exponential moving average (EMA) needs 21 closes to produce its first value.',
  },
  {
    id: 'strategy',
    topic: 'RSI recovery',
    question: 'What does the RSI recovery strategy do?',
    answer:
      'The example uses a 14-period relative strength index (RSI). It signals a $100 buy when RSI is below 30, there is no open position and at least three bars have passed since any prior exit. It signals a sale when RSI is above 65 or the open position has lost at least 5%. A signal does not guarantee a fill at that price.',
  },
  {
    id: 'fills',
    topic: 'Fees and fills',
    question: 'How does Bonsai calculate simulated fills?',
    answer:
      'A historical signal uses the next candle’s open, with 0.50% slippage against the trade and a 0.30% fee per fill. For a $100 buy at a $100 opening price, the simulated fill price is $100.50 per token and the cash balance falls by $100.30. Zero-volume candles cannot fill orders. The model does not check historical liquidity or request executable quotes.',
  },
  {
    id: 'results',
    topic: 'Performance',
    question: 'How do I read net P&L and maximum drawdown?',
    answer:
      'Net profit or loss (P&L) is final equity minus the starting $10,000. Equity includes remaining cash and any open position valued at the latest close. Maximum drawdown is the largest percentage drop from a previous equity peak. A run can end with a gain even after a deep drawdown. Simulated results cannot predict future returns.',
  },
  {
    id: 'accounts',
    topic: 'Private workspace',
    question: 'Do I need an account to test a strategy?',
    answer:
      'Anyone can use Studio, browse published strategies and run the public agent demo. Create an account with a handle and password to save rules, track paper balances or connect your own agent. Use a password manager because there is no email recovery. Save run keeps your rules and a server-checked backtest under Portfolio. Reopening a rolling period uses the latest candles.',
  },
  {
    id: 'publish',
    topic: 'Strategy sharing',
    question: 'What can another trader see or copy?',
    answer:
      'Strategies start private. Publish from Portfolio to share your profile, rules, pool, candle interval and a new benchmark. Your bots, credentials and saved runs stay private. In Traders, select Try in Studio to inspect a strategy or Clone strategy to save an independent copy. Unpublishing removes the listing and leaves existing copies intact.',
  },
  {
    id: 'ranking',
    topic: 'Leaderboard',
    question: 'How are trader strategies ranked?',
    answer:
      'Bonsai compares strategies within one pool over December 1–7, 2026 UTC. Each trader’s best eligible result is ranked by net P&L, with lower maximum drawdown breaking ties. Rankings require complete CoinGecko history and at least one simulated fill. Even a first-place strategy can lose money. These results are historical simulations.',
  },
  {
    id: 'bots',
    topic: 'Paper bots',
    question: 'How is a paper bot different from a backtest?',
    answer:
      'A backtest replays historical candles. A paper bot runs on the server as new five-minute candles close, even after you close Studio. It uses the next observed close for simulated fills and cancels a pending order if it misses an interval. Sign in, create a stopped bot in Bots and start it when ready. Pausing or stopping preserves open positions. Portfolio uses the last observed price for each bot.',
  },
  {
    id: 'agents',
    topic: 'Claude Code and Codex',
    question: 'Can I run a backtest from Claude Code or Codex?',
    answer:
      'Yes. For your own strategy, sign in and open Agent, then My workspace. Issue a scoped token for the Model Context Protocol (MCP). Read access is enough for backtests. Bind a market and strategy, test the connection and copy the client configuration. Only share the issued agent token with your client. Ask the agent to call get_context, then backtest_strategy with {}. Later edits in Studio leave the saved strategy unchanged.',
  },
];
