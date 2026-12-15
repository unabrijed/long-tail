// The public guide, its structured answers and the Markdown edition share this copy.
export const introduction =
  'Bonsai is a Solana strategy studio for testing trading rules on CoinGecko pool data. Backtests replay past prices. Paper bots and copies simulate trades as new prices arrive. You can check the results in Studio or use Claude Code or Codex to compare two runs.';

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
    link: { label: 'Connect Claude Code or Codex to the demo', href: '/agents' },
  },
  {
    id: 'funds',
    topic: 'Wallet access',
    question: 'Can an AI agent or a paper bot spend my Solana tokens?',
    answer:
      'No. Backtests, paper bots and automatic copies use virtual balances. The public agent demo can only read its settings and run historical simulations. A real Jupiter swap uses a separate screen and requires your approval in a connected wallet every time.',
  },
  {
    id: 'start',
    topic: 'Your first backtest',
    question: 'How do I backtest SOL/USDC in Bonsai?',
    answer: [
      'For a guided example, open Guided demo in Studio. Select Run baseline, choose an RSI entry threshold and select Compare runs. Use Show buy on chart to check the price and fee for the last buy.',
      'Open Studio with SOL/USDC on Orca, or search by ticker, pair or pool address. If tokens share a symbol, check the mint in Market details.',
      'Choose 7D and 15m for a week of 15-minute candles. Start with RSI recovery or change the order size, exposure limit and rules in Builder.',
      'Select Run backtest. Compare net profit or loss with maximum drawdown in Performance. Open Fills and select a trade to locate it on the chart.',
      'Open Decisions to see the latest 50 signals and the conditions behind them. Change one rule and rerun over the same dates to compare results.',
    ],
    link: { label: 'Start the guided demo', href: '/#demo' },
  },
  {
    id: 'history',
    topic: 'Market data',
    question: 'How much Solana history can I test?',
    answer:
      'Choose up to 30 rolling days or an inclusive UTC date range of up to 30 days. Recent loads up to 1,000 five-minute candles from the CoinGecko API. A new pool may have less history. Check the dates and bar count before comparing runs. Zooming changes the view only.',
    link: { label: 'Data by CoinGecko API', href: 'https://www.coingecko.com/en/api' },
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
      'Anyone can use Studio, browse published strategies and run the public agent demo. Sign in to save rules, track paper balances and connect an agent. Save run keeps your rules and a server-checked backtest in Portfolio. Reopening a rolling period uses the latest candles.',
  },
  {
    id: 'recovery',
    topic: 'Sign-in and recovery',
    question: 'How do I sign in and recover my account?',
    answer: [
      'Select Sign in, enter your email and choose Continue with email. Enter the six-digit code from Privy. Bonsai assigns a handle on your first visit. You need no password or wallet signature. Use the same email each time to return to your saved strategies.',
      'If you used a wallet or password before, select Other sign-in options and use your original method. Signing in by email creates a separate profile unless that email already has a Bonsai workspace. Your public handle and display name never need to contain your email address.',
      'For email access, recover your inbox through your email provider. For wallet or password accounts, save a one-time backup code under Wallet & recovery. To use it, choose Use an existing password, then Forgot password? A reset clears sessions, agent keys and wallet sign-in. It cannot restore a wallet or its funds.',
    ],
  },
  {
    id: 'publish',
    topic: 'Strategy sharing',
    question: 'What can another trader see or copy?',
    answer:
      'Strategies start private. Publish from Portfolio to share your profile, rules, pool, candle interval and a benchmark. Bots, credentials and saved runs stay private. Follow saves the trader to your private list. Clone strategy saves independent rules. Unpublishing removes the listing, stops live tracking and freezes paper copies. Saved clones stay in their owners’ libraries.',
  },
  {
    id: 'ranking',
    topic: 'Leaderboard',
    question: 'How are trader strategies ranked?',
    answer:
      'Leaderboard compares historical simulations on one pool over December 1–7, 2026 UTC. It needs a full week of CoinGecko candles. Live shows new paper results since each owner started tracking, so start times can differ. Only current runs with a simulated fill qualify. Both views rank each trader’s best eligible strategy by net P&L, then lower maximum drawdown. First place can still lose money.',
  },
  {
    id: 'copy',
    topic: 'Paper copies',
    question: 'How do live tracking and automatic copying work?',
    answer: [
      'Publish a strategy and select Start live tracking to begin with $10,000 of virtual cash. New fills and performance become public. Your private bot history stays private.',
      'Open a tracked strategy from another trader and select Copy paper trades. Choose $1–$10,000 of virtual cash. A $500 copy mirrors 5% of each future buy, subject to cash on hand. A sell closes only the position in your copy. Past trades are never replayed.',
      'Go to Portfolio → Copies to see results or stop. Stopping the source clears its public score and freezes copies at their last mark. No copy can touch a wallet.',
    ],
  },
  {
    id: 'swaps',
    topic: 'Jupiter swaps',
    question: 'How do I make a real Solana swap?',
    answer: [
      'On a deployment with swaps enabled, select a pool in Studio, then Swap. Sign in and connect the wallet linked to your account. Compare both mint addresses with the assets you intend to exchange. Token symbols can repeat.',
      'Enter an amount and select Get live quote. Jupiter may route through other pools. The price can differ from a historical close. Review the minimum received, 0.50% slippage limit, network fee and any account deposit. You need real tokens and SOL for fees.',
      'Check the details and select Review in wallet. Each transaction needs a separate signature. If the status is uncertain, check the signature in Solana Explorer before trying again. When session storage is available, reopening Swap in the same tab restores the receipt and checks the status without resubmitting. Agents, bots and paper copies cannot approve or submit a swap.',
    ],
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
