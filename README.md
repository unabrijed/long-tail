# Bonsai

**Trade beyond price with Bonsai. Build, backtest and paper trade Solana strategies without writing code.**

We tested two ways to buy a dip on Orca’s SOL/USDC pool using 15-minute candles from the [CoinGecko API](https://www.coingecko.com/en/api). One rule waited for SOL to close below $56. The other waited for RSI to fall below 30. On December 5, 2026, the simulated buys came 45 minutes apart.

In Studio, you can inspect each simulated trade on the chart and share your rules with other traders. Bots and automatic copies use virtual funds. Where enabled, real Jupiter swaps require a separate wallet approval for each trade.

**What happens if you loosen the entry rule?** Open the [15-minute SOL/USDC backtest](https://tradebonsai.vercel.app/#demo-15m) without signing in or connecting a wallet. In **Builder**, change the first entry condition from **RSI (14) < 30** to **RSI (14) < 40** and select **Run backtest**. Open **Fills** to check a simulated trade against the chart.

On Orca’s SOL/USDC pool during December 1–7, 2026 UTC, the higher threshold increased fills from **13 to 23** and the net loss from **$31.02 to $41.10**. Maximum drawdown rose from **0.31% to 0.46%**. Both simulations started with $10,000, used $100 orders and assumed a 0.30% fee and 0.50% slippage per fill. These are historical simulations. Actual liquidity and execution prices can differ.

[Open Studio](https://tradebonsai.vercel.app/) · [Three published strategies](https://tradebonsai.vercel.app/#trader/unabrijed) · [Example rules and results](docs/strategies/README.md) · [Try the agent](https://tradebonsai.vercel.app/#agent) · [Backtesting guide](https://tradebonsai.vercel.app/guide) · [Data by CoinGecko API](https://www.coingecko.com/en/api)

## Try the demo

### Test one rule in two minutes

After `yarn install --frozen-lockfile`, run `yarn demo` from the repository root and open the [guided demo](http://127.0.0.1:3162/#demo). You can also choose **Guided demo** in Studio. The local command builds and serves Bonsai on loopback. It uses only the CoinGecko key from the shell or root `.env` and leaves accounts, workers and swaps off. Press **Ctrl+C** to stop.

1. Select **Run baseline**. Bonsai tests a $100 buy when RSI is below 30 on 672 fifteen-minute SOL/USDC bars from December 1–7, 2026 UTC. Check the fill count and net P&L.
2. Leave **40** selected and choose **Compare runs**. The only change is the entry threshold. On the recorded week the original had **13 fills and −$31.02**. The edit had **23 fills and −$41.10**. More trades cost $10.08 in net P&L here. CoinGecko revisions can change these numbers.
3. Select **Show buy on chart**. Match the timestamp, fill price and fee to the last simulated buy. The signal comes from the previous bar. Use **Try another threshold** to test **20**, or **Open in Studio** to edit the rules further. **Start over** resets the experiment.

If the complete week is unavailable, choose **Use practice data**. Generated prices run through the same engine. They have different results and stay in the walkthrough. **Exit demo** returns to your Studio draft.

### Compare intervals with an agent

**In your browser**, open the [public demo](https://tradebonsai.vercel.app/#agent) and select **Run comparison**. No signup, API key or wallet is needed. The browser runs the same MCP tools as the agent. Open **Inspect evidence** for the candle hash and latest fill, or select [5m](https://tradebonsai.vercel.app/#demo-5m) or [15m](https://tradebonsai.vercel.app/#demo-15m) to inspect that run in Studio.

**With an agent**, choose one command in a terminal, then start a new session in your signed-in client. The demo does not need a Bonsai credential.

```sh
# Codex
codex mcp add bonsai_demo --url https://tradebonsai.vercel.app/api/mcp/demo

# Claude Code
claude mcp add --transport http bonsai_demo https://tradebonsai.vercel.app/api/mcp/demo
```

Ask your agent this question.

> Use bonsai_demo to check the scope, then backtest 5m and 15m. Verify that both runs used the same candle hash. Which interval had less drawdown, and what did it cost in net P&L? Explain the final 15m fill using the signal, price and fee. Cite the Solana pool and UTC dates.

The public endpoint exposes only `get_context` and `backtest_strategy`. The agent checks the scope and calls the backtest once per interval. It interprets the outputs from the simulation engine. The server fixes the pool, strategy, week and costs and rejects overrides or incomplete data. The public tools have no access to bots, credentials or the workspace database.

![Two runs of RSI recovery using the same week of Orca SOL/USDC candles, with the Codex setup and prompt](docs/screenshots/comparison.png)

### Reproduce the answer

With Node 22 or later, run `node scripts/verify-demo.mjs` from the repository root. The script checks the public tool list, fetches the same candles as Studio, verifies their SHA-256 hash and independently replays both runs locally. It checks the reported performance, fees, fill count and latest fills. No dependencies, credentials or local services are needed for this check.

The recorded example covers **December 1–7, 2026 UTC**. The 15-minute simulation had slightly lower maximum drawdown. Both simulations lost money, and the 15-minute run lost $1.01 more. The result includes open positions marked at the final close. Historical results cannot predict future performance.

| Interval | Completed bars | Fills | Fees | Net P&L | Maximum drawdown |
| --- | ---: | ---: | ---: | ---: | ---: |
| 5 minutes | 2,016 | 27 | $8.05 | −$30.01 | 0.3220% |
| 15 minutes | 672 | 13 | $3.83 | −$31.02 | 0.3143% |

[Data by CoinGecko API](https://www.coingecko.com/en/api) · [Orca SOL/USDC pool](https://www.geckoterminal.com/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE). The table records a run from the deployed app. New runs fetch the source data again, so upstream corrections can change the results.

## How CoinGecko API is used

The server calls the CoinGecko Pro REST API for Solana pool rankings, search, base-token identities, liquidity, volume and [pool OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address). It pages backward through completed five-minute candles in USD, removes overlap and shares cached requests. A full 30-day window takes about nine requests. Missing history is flagged, and a provider failure leaves the last successful run visible.

Studio and the MCP tools use the same backtest engine. The public comparison checks that both timeframes use the same source candles by comparing their SHA-256 hashes. The paper worker evaluates rules as new five-minute candles close. See [when simulated orders fill](#simulation-semantics).

For a wallet swap the API requests [the selected pool and its token relationships](https://docs.coingecko.com/reference/pool-address). It requires the exact Solana pool, two distinct mints and integer decimal counts. A ticker match alone is never enough. A browser checks the mint accounts on Solana and asks Jupiter for a fresh executable route.

## How Solana is used

Bonsai tests strategies against the onchain history of a specific Solana liquidity pool. A ticker can refer to more than one mint. Check the mint and pool address in **Discover** before selecting a market. The example uses [Orca’s SOL/USDC pool](https://www.geckoterminal.com/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE). Backtests, paper bots and automatic copies never submit onchain orders. [Wallet-approved swaps](#wallet-approved-swaps) use a separate execution path.

## Long Tail hackathon

Bonsai is our entry in the [Trading & Financial Markets track](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data/) of the CoinGecko API and Superteam Long Tail hackathon. Work since December 1, 2026 includes Solana pool discovery, the visual rule builder, the backtest engine, persistent paper bots, strategy publishing and paper trade copying. Claude Code and Codex can replay backtests through MCP, and the [verification script](scripts/verify-demo.mjs) independently checks the public results.

## Local setup

Install Node 22+ and Yarn 1.22.22. From the repository root, run the following commands.

```sh
yarn install --frozen-lockfile
test -f .env || cp .env.example .env
```

See [AGENTS.md](AGENTS.md) for a map of the codebase, test commands and the boundaries between simulations and real swaps.

Set `COINGECKO_API_KEY` in the root `.env` to a server-side key with access to the Pro onchain endpoints.

For passwordless sign-in, enable [Privy email codes](https://docs.privy.io/authentication/user-authentication/login-methods/email), allow the exact website origins in the [dashboard](https://dashboard.privy.io) and set `PRIVY_EMAIL_APP_ID` on the API. Leave `PRIVY_APP_ID` and `PRIVY_APP_SECRET` empty for email-only access. The API verifies Privy’s signed access token and creates a Bonsai session. It stores a hash of the app ID and Privy user ID. Email sign-in requires no wallet, signature, handle selection or password.

For optional wallet creation and real swaps, `PRIVY_APP_ID` also supplies the email app ID when `PRIVY_EMAIL_APP_ID` is empty. External Wallet Standard sign-in works independently. See [release checks](docs/release.md).

### Try the workspaces locally

Review the [light theme screenshots and comparison](docs/light-theme/README.md) offline, or use the [product checklist](docs/light-theme/checklist.md) with the local preview.

Install PostgreSQL with `initdb` and `postgres` on your PATH or set `PG_BINDIR` to the directory containing both programs. Run as a regular user.

```sh
yarn preview:workspaces --examples
```

Open the [local leaderboard](http://127.0.0.1:3148/#leaderboard). Open a strategy, select **Clone strategy** and create your own account. The copy is private. The three example accounts use CoinGecko candles and the same scoring API as any other trader. Omit `--examples` to start empty.

For a one-account walkthrough, open [Live](http://127.0.0.1:3148/#live), select Moss’s **Measured entries** and choose **Copy paper trades**. Enter a virtual budget and check **Portfolio → Copies**. Moss begins tracking at launch. It can take several new five-minute closes for a signal and fill to appear. Until then, look under **Awaiting a rank**.

The command builds the web app and starts it with a paper worker and a temporary PostgreSQL server on loopback. It reads only the CoinGecko key and optional public Privy app IDs from the root `.env` or shell. It ignores existing database settings and operator tokens. **Ctrl+C discards the preview database**, including its accounts, strategies and bots. A Privy wallet and any confirmed on-chain activity persist independently. Use an unfunded test wallet and stop at a quote when testing.

### Run individual services

Leave the database fields empty for the public demo and Studio alone. Run `yarn api` and `yarn dev` in separate terminals. Open [localhost:3000](http://localhost:3000). The standalone API listens on port 4000. The web development server uses that URL by default.

Run `node scripts/verify-demo.mjs http://localhost:4000` to verify the local service. Use the client configuration displayed by the local Agent tab to connect to your local server.

For accounts, strategy sharing, agent credentials and paper bots, use a separate PostgreSQL database. Check that `DATABASE_URL` in the root `.env` points to that database **before running migrations or starting the worker**. For a remote database with a private CA, set `DATABASE_SSL_CA_FILE` to the trusted CA file and `DATABASE_SSL_SERVERNAME` to the name on its certificate. Run `yarn migrate`, restart the API and launch `yarn worker` separately. Keep all secret values out of browser variables, screenshots and Git.

Use the same hostname for the web app and API, including in development. Set `WEB_ORIGIN` to the exact browser origin. For the default ports use `http://localhost:3000` and `http://localhost:4000` respectively. If overriding the browser API URL, set `NEXT_PUBLIC_API_URL` in `apps/web/.env.local` or the web process. A root `.env` is read by the standalone API and worker scripts.

Accounts work without an operator token. To keep the original operator workspace, set a random server-side `API_TOKEN` generated with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. The operator and its existing credentials remain separate from personal accounts.

## Trader workflow

The links below use the [local setup](#local-setup) so you can test publishing and copying with disposable accounts. On the [public site](https://tradebonsai.vercel.app/), published strategies and profiles are visible to other visitors.

1. Open [Studio locally](http://localhost:3000/#demo-15m). Select **Save run** and sign in. With Privy configured, enter your email and the code sent to your inbox. Without Privy, create a local account with a handle and password. The server recalculates the result from CoinGecko and checks the input hash. Refresh if the rolling window changed.
2. Open **Portfolio → Strategies**. You can also save rules before running a simulation. A change to the rules, strategy name, pool or interval creates a separate version. Reopening the same version updates its default date selection. **Backtests** keeps the last 100 explicitly saved runs. Reopening a rolling range fetches the current window.
3. Select **Edit profile** to choose a display name and bio. **Publish** shares those details, your handle, strategy rules, market, interval and a new benchmark. Bots, saved runs and credentials stay private. **Unpublish** removes the public listing and shared link. It cannot recall independent copies.
4. In a separate browser profile, open [Traders](http://localhost:3000/#traders). Pick a trader, inspect their entry and exit conditions, then **Try in Studio** without signing in. **Clone strategy** saves an independent copy in the second account. Neither action starts a bot.
5. From the copy, open **Agent → My workspace** to issue a scoped credential. Use **Bots** to create a stopped paper bot if you want to monitor new five-minute candles. Start it explicitly and inspect your portfolio and decisions.
6. In the original account select **Start live tracking** on the published strategy. In the second account, use **Traders → Live** to find it. **Follow** saves the trader’s profile. **Copy paper trades** starts a separate simulation after you confirm its budget.

The [leaderboard](http://localhost:3000/#leaderboard) ranks one strategy per trader per pool. It uses the same December 1–7, 2026 UTC benchmark as the public demo, the published interval, $10,000 virtual capital, 0.30% fees and 0.50% slippage. The server calculates scores from completed candles, checks the pool's input hash and excludes incomplete histories and zero-fill runs. Higher net P&L wins, then lower maximum drawdown and earlier publication. The best historical result can still be a loss. No trader records are seeded on installation.

![Three local demo accounts ranked on the same Orca SOL/USDC candles, each showing a simulated loss](docs/screenshots/traders.png)

The screenshot uses three local example accounts. Each score comes from a server-side backtest with [CoinGecko API data](https://www.coingecko.com/en/api).

### Live paper rankings and automatic copies

The [live view](http://localhost:3000/#live) ranks each trader’s best current simulation per pool by net P&L and then lower drawdown. Each opt-in run begins with $10,000. Its start time and last mark are visible. It needs at least one fill, a fresh price and an active worker to rank. Earlier candles can warm up indicators. They cannot produce historical trades for a new run. A restarted run begins from zero performance. Start dates can differ and owners can stop runs, so these results do not represent lifetime returns.

A copy mirrors only future simulated fills. A $500 budget takes 5% of the source’s next buy, limited by cash after fees. A sell closes only what the copy owns. **Portfolio → Copies** shows balances separately from private bots. Stopping, unpublishing or deleting the source freezes copies at the last mark and clears the live public score. Unfollowing leaves an existing paper copy running. Each account supports up to five public runs, 20 paper copies and 100 followed profiles.

### Wallet-approved swaps

**Studio → Swap** opens the selected pair on Solana mainnet when the deployment has a database, CoinGecko key and `PRIVY_APP_ID`. Connect the wallet linked to your account. Confirm both mint addresses. A quote sends the public address, mints and exact input to [Jupiter Build](https://developers.jup.ag/docs/swap/build) and checks the network through the [Privy Solana RPC configuration](https://docs.privy.io/basics/react/advanced/configuring-solana-networks). Jupiter can route across different pools from the historical chart.

The browser verifies the supported Jupiter v6 exact-input instructions and wallet accounts, compiles the transaction against on-chain address tables, simulates the resulting balances and displays the minimum received, fees and any account deposit. Slippage is limited to 0.50%. Quotes expire after 30 seconds. Unsupported routes, an existing wrapped SOL account that would be closed, or insufficient funds prevent approval. A rate limit or a failed simulation requires a new quote.

Swaps spend real tokens. Approve only after reviewing the full wallet prompt. The browser checks the returned message, signature, linked wallet and session before a single submission. When session storage is available, the tab keeps the public signature for that wallet until you dismiss the receipt or close the tab. Returning checks the status without submitting again. If the result is unclear, inspect the signature on Solana Explorer before trying again. The server never receives a wallet key or signed transaction. Agent tokens, backtests, bots, following and paper copying have no swap execution path.

### Account boundaries

Each handle owns up to 20 bots, 20 active agent tokens and 100 saved strategies. A bot’s cash and last marked positions count toward portfolio equity even while it is paused or stopped. Deleting a stopped bot removes that balance and its decisions. Deleting a strategy removes its saved runs and public listing. It leaves bot and credential snapshots intact.

Email accounts receive a permanent handle automatically. Sign in with the same email to reopen the workspace. Set a display name in **Edit profile**. Your profile is public only while you have a published strategy. A session lasts at most 14 days.

For an existing wallet or password account, use **Other sign-in options** and your original method. A matching handle never links an email to a previous account. Under **Wallet & recovery**, link a wallet to a password account or save a one-time backup code. Wallet login uses a site-bound, single-use signed message valid for five minutes. **Change password** signs out other sessions and clears the backup code.

**Forgot password?** accepts a handle, backup code and new password. It revokes all sessions and agent keys, consumes the code and unlinks the old wallet. Sign in again and save a new code. This recovers only the Bonsai workspace. For an email-only account, restore access to the original inbox through your email provider. Bonsai cannot recover a lost wallet or its funds.

Passwords use salted scrypt. The database stores hashes of opaque session identifiers and issued tokens. HTTPS deployments use host-only Secure, HttpOnly, SameSite=Strict cookies. Browser writes check the configured origin and the active handle. A supplied bearer credential always uses its own permissions. Only issued agent credentials can call private MCP. See the [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) guidance.

## Explore Studio

![The full seven-day SOL/USDC simulation with trade markers, RSI, equity and strategy rules](docs/screenshots/studio.png)

Studio opens with the SOL/USDC market on Orca and a historical simulation of the RSI recovery strategy. Select the pair, press `/`, or open Discover to find another market. Search by ticker (`JUP`, `bonk`, `$WIF`) or pair (`SOL/USDC`). Choose a row, or press Enter when all exact ticker matches share a token mint. If different tokens use the same ticker, open the info button to check the mint and copy the pool address. Direct address input also works.

Use Builder to edit the order size, exposure limit and entry or exit rules. Use JSON for nested conditions. Choose **Run backtest** to see performance, fills and decisions. Studio and agent backtests use completed 5m, 15m or 1h bars. Longer bars include only full UTC-aligned groups of five-minute candles. Paper bots continue to use 5m candles.

### Explore a backtest

**Recent** uses the latest page of up to 1,000 five-minute candles. Choose 7D, 14D, 30D or **Custom** to change the simulation period. Custom accepts 1–30 rolling days or a UTC date range of up to 30 days, including both dates. Young pools may have fewer bars. A full 30-day load takes about nine CoinGecko pages. Cancelling keeps the previous period.

Drag to pan, scroll or pinch to zoom, and hover or long-press to inspect the same candle across price, RSI and equity. Drag pane dividers to resize. **Fit** shows the entire run. **Latest** and double-click restore the recent view. With the plot focused, use the left and right arrows, +/−, Home and End. Zooming only changes the view.

Open **Indicators** to toggle volume, EMA 9/21, RSI 14, simulated fills and equity. Search by name or abbreviation to add chart studies such as Bollinger Bands, MACD and VWAP. Use the settings icon beside a study to adjust its inputs or line colors. Add the same study again to compare periods. **Use strategy defaults** removes extra studies and restores the strategy overlays.

Extra studies use [lightweight-charts-indicators](https://github.com/deepentropy/lightweight-charts-indicators) on the selected pool’s completed candles. They affect only the chart. The strategy builder, backtests and paper worker still use the shared core indicators. Studio keeps the chart view, indicators and pane sizes when you visit another tab and come back. Strategy edits clear previous simulation results until you run again.

Arrows mark simulated fills. Select a marker or a row in **Fills** to inspect the candle, price, quantity, fee and realized P&L. Fills appear newest first, with up to 50 per page. The double arrows jump to the newest or oldest page.

![The last simulated purchase pinned to the fifteen-minute candle and the fill ledger](docs/screenshots/fill.png)

In Bots, sign in or use a legacy workspace token. Create a stopped bot and start it when ready. Refresh to inspect balances and decisions. Pause and stop cancel pending intents and preserve positions without liquidating them.

## Connect a private agent

1. Choose a market and interval in Studio, edit the strategy and run a backtest. Select **Connect agent** in Performance or open **Agent → My workspace**.
2. Sign in, bind the credential to this market, the strategy snapshot, or both, and issue a new agent token. Read access includes backtesting. Enable paper bot management only when needed. Existing workspace credentials retain their original access.
3. Save the issued token privately and select **Test connection**. This checks the hosted MCP endpoint and confirms the stored target. It cannot check a local client’s configuration.
4. Set `BONSAI_AGENT_TOKEN` in the environment of the client process. Copy the matching configuration from Agent into [Codex](https://developers.openai.com/codex/mcp/) or [Claude Code](https://code.claude.com/docs/en/mcp), then restart the client. The hosted transport uses Streamable HTTP at `/api/mcp` on Vercel or `/mcp` on the standalone API, using the issued bearer token. Keep the workspace token out of agent settings.

Call `get_context` to inspect the snapshot. When both market and strategy are bound, call `backtest_strategy` with `{}`. Otherwise supply the missing strategy or a pool selected via `search_markets`. An optional `timeframe` overrides the default interval. New connections inherit the Studio period. Existing credentials default to `recent`. Market discovery is public. Private bots, decisions, control commands, and simulations are limited to the bound market and strategy. Changes in Studio do not modify existing snapshots. Revoke old credentials from Agent.

The following paths are relative to the API base. The optional `history` string is shared by the `GET /v1/candles` query, `POST /v1/backtests` body, agent target and `backtest_strategy` arguments. Pass `recent`, `1d` through `30d`, or dates like `2025-01-01..2025-01-30`. The candles endpoint returns JSON by default. With `Accept: application/x-ndjson`, it streams progress records with `loaded` and `total`, followed by the completed response or an `error` record.

The local stdio adapter remains available via `node packages/mcp/src/index.js` with `TAILSMITH_API_URL` and `TAILSMITH_API_TOKEN`. Agent tokens cannot issue credentials or execute real transactions.

## Simulation semantics

Historical signals fill at the next candle open. Forward paper signals fill at the next observed completed candle price. Both assume a 0.30% fee and 0.50% slippage per fill. Zero-volume candles cannot fill orders. A missed interval cancels pending paper orders. Indicators need warm-up. The simulation does not model historical liquidity or executable quotes.

Bot state and decision insertion commit atomically under a PostgreSQL row lock. Candle identifiers prevent duplicate decisions. Initial paper balance is $10,000 virtual USD per bot. Create a new bot to change its saved strategy. The worker prioritizes bots with the oldest poll time and rechecks running status after fetching a market.

## Tests

`yarn test` runs engine, market data and authentication tests. Set `TEST_DATABASE_URL` to a dedicated test database to also run real PostgreSQL/API/MCP integration coverage. Never use a production database for integration tests. The test creates and deletes its own records and launches an API on localhost:14567. `yarn build` validates the frontend.

Run `yarn playwright install chromium` once, then `yarn test:web` for Studio and public discovery checks, or `yarn test:charts` for just the chart suite. The tests use deterministic candles and need no CoinGecko key. They launch a web server on port 3145 unless `CHART_TEST_URL` points to an existing Studio server with an API URL configured.

To check the chart in WebKit, run `yarn playwright install webkit` and `yarn test:charts --browser=webkit`. The multi-touch gesture test runs in Chromium because it uses the Chrome DevTools Protocol.

For account and wallet browser tests, set `TEST_DATABASE_URL` to a **local test database** whose user can create schemas. Run `NEXT_PUBLIC_API_URL=/api yarn build`, then `yarn test:workspaces` or `yarn test:workspaces --browser=webkit`. The harness starts the built app on 127.0.0.1:3157 and drops each temporary schema afterward. It covers account isolation, publishing, following, automatic copying, agent scopes, recovery and wallet approval. The wallet test uses an ephemeral key, synthetic balances and an intercepted RPC. No signed transaction reaches a network.

## Search, sharing and AI readers

The web build publishes the following resources without a database or market data connection.

| Path | Purpose |
| --- | --- |
| `/` | Studio, with links to both guides and a summary for browsers without JavaScript |
| `/guide` | Backtesting, simulated fills, paper copies, accounts and wallet approvals |
| `/agents` | Public MCP setup, tool arguments and instructions for verifying a comparison |
| `/llms.txt` | [Markdown index](https://llmstxt.org/) of public sources and interactive tools |
| `/llms-full.txt` and `/agents.md` | Markdown copies with links to individual answers and canonical HTML pages |
| `/robots.txt` and `/sitemap.xml` | Crawler policy and the three public HTML URLs |

[site.js](apps/web/app/site.js) defines the public pages, titles, descriptions, canonical URLs and social cards. Studio tabs, trader links and strategy links use fragments. The sitemap excludes fragments, private data, API routes and Markdown copies. The web server serves the public MCP guide for `/Agents.md` and `/AGENTS.md` as well. The repository's contributor instructions stay separate.

Set `SITE_URL` to the public web origin in Vercel or `apps/web/.env.local` before building if it differs from `https://tradebonsai.vercel.app`. Use that same public origin for preview builds. Non-production Vercel builds and `BONSAI_REVIEW_BUILD=1` send `noindex, nofollow` in the HTML and omit the sitemap from `/robots.txt`. Crawlers can read those directives. The API sends `X-Robots-Tag` on responses. The site excludes `/api/` from crawling, and the standalone API exposes a separate `/robots.txt`.

For optional site verification, set `GOOGLE_SITE_VERIFICATION` and `BING_SITE_VERIFICATION` to the public `content` values from [Google Search Console](https://support.google.com/webmasters/answer/9008080) and [Bing Webmaster Tools](https://www.bing.com/webmasters/). Rebuild, verify the homepage tags and submit `/sitemap.xml` for the public origin.

Edit the [backtesting answers](apps/web/app/guide/content.js) or [agent answers](apps/web/app/agents/content.js) once to update the visible guide, Schema.org FAQ and Markdown together. Run `yarn test:web discovery.spec.js` to check these against the rendered pages with JavaScript off. Run `yarn assets` after changing the artwork or share card copy to regenerate the PNG previews, browser icons and install icons in `apps/web/public` with local Chromium. Commit the generated files with their source.

## Hosting

The [production site](https://tradebonsai.vercel.app) serves the shared Fastify API through the Next.js Node runtime under `/api`. [Health](https://tradebonsai.vercel.app/api/health) reports database connectivity and the latest worker heartbeat. A push to `sacred` deploys the site and API together. The existing `@tailsmith` package names and `TAILSMITH_*` variables are retained for compatibility.

- **Vercel** uses `apps/web` as its root and always calls same-origin `/api`. Set `WEB_ORIGIN` and `SITE_URL` to the production origin. Set `PRIVY_EMAIL_APP_ID` for email codes. Only set `PRIVY_APP_ID` to additionally enable Privy wallets and real swaps. Store the CoinGecko key, optional operator token, database URL and TLS configuration as server-only secrets. Use inline `DATABASE_SSL_CA` for hosted services. The Next.js route never runs migrations or starts a worker. A branch preview needs its own database, migration, provider credentials and worker. Browser writes on previews accept the deployment and branch URLs from Vercel.
- **Railway** hosts PostgreSQL and the persistent paper worker. The worker uses `yarn start` with `TAILSMITH_SERVICE=worker`, the private database connection, TLS configuration and CoinGecko key. Run migrations before first use. A separate API process is also supported with `TAILSMITH_SERVICE=api`. Its routes start at `/` without the Vercel prefix.
- **Release checks** include `node scripts/verify-demo.mjs`, a recent worker heartbeat, `/api/v1/pools?q=JUP`, a full 30-day history and a scoped MCP backtest. A 31-day request must return HTTP 400. Check all three public pages, share cards, the sitemap, robots rules and Markdown files on the canonical domain.
