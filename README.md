# Bonsai

Solana strategy workbench with historical simulation, persistent paper bots, and Claude/Codex controls. Real-money execution is not implemented.

## Development — no Docker required

The existing `@tailsmith` package scope, `TAILSMITH_*` environment variables and hosting URLs remain in use for compatibility.

Use Node 22+ and Yarn 1.22.22. Install with `yarn install --frozen-lockfile` from the workspace root. Copy `.env.example` to `.env` and configure Railway Postgres `DATABASE_PUBLIC_URL` as local `DATABASE_URL`, a random `API_TOKEN`, and your CoinGecko Analyst key. Keep `.env` private.

For local TLS, set `DATABASE_SSL_CA_FILE` to the database root CA retrieved through authenticated Railway SSH and `DATABASE_SSL_SERVERNAME=postgres.railway.internal`. The app verifies the certificate chain and certified internal hostname through the public TCP proxy. The current checkout is already configured in ignored `.env` and `.local/`.

Run `yarn migrate`, then `yarn api`, `yarn worker`, and `yarn dev` in separate terminals. Local web runs on port 3000 and API on 4000. The worker remains alive independently of the browser.

Studio opens with the SOL/USDC market on Orca and a historical simulation of the RSI recovery strategy. Select the pair, press `/`, or open Discover to find another market. Search by ticker (`JUP`, `bonk`, `$WIF`) or pair (`SOL/USDC`). Choose a row, or press Enter when all exact ticker matches share a token mint. If different tokens use the same ticker, open the info button to check the mint and copy the pool address. Direct address input also works.

Use Builder to edit the order size, exposure limit and entry or exit rules. Use JSON for nested conditions. Choose **Run backtest** to see performance, fills and decisions. Studio and agent backtests use completed 5m, 15m or 1h bars. Longer bars include only full UTC-aligned groups of five-minute candles. Paper bots continue to use 5m candles.

### Explore a backtest

**Recent** uses the latest page of up to 1,000 five-minute candles. Choose 7D, 14D, 30D or **Custom** to change the simulation period. Custom accepts 1–30 rolling days or a UTC date range of up to 30 days, including both dates. Young pools may have fewer bars. A full 30-day load takes about nine CoinGecko pages. Cancelling keeps the previous period.

Drag to pan, scroll or pinch to zoom, and hover or long-press to inspect the same candle across price, RSI and equity. Drag pane dividers to resize. **Fit** shows the entire run. **Latest** and double-click restore the recent view. With the plot focused, use the left and right arrows, +/−, Home and End. Zooming only changes the view.

**Indicators** controls volume, EMA 9/21, RSI 14, simulated fills and equity. Studio keeps the chart view, indicators and pane sizes when you visit another tab and come back. Strategy edits clear previous simulation results until you run again.

Arrows mark simulated fills. Select a marker or a row in **Fills** to inspect the candle, price, quantity, fee and realized P&L. Fills appear newest first, with up to 50 per page. The double arrows jump to the newest or oldest page.

In Bots, enter your workspace token (held only in component memory), create a stopped bot, and start it. Refresh to inspect balances and decisions. Pause and stop cancel pending intents and preserve positions without liquidating them.

## Agent connection

1. Choose a market and interval in Studio, edit the strategy and run a backtest. Select **Connect agent** in Performance or open the **Agent** tab.
2. Bind the credential to this market, the strategy snapshot, or both. Enter your operator API token and issue a new agent token. Read access includes backtesting. Enable paper bot management only when needed. Existing workspace credentials retain their original access.
3. Save the issued token privately and select **Test connection**. This checks the hosted MCP endpoint and confirms the stored target. It cannot check a local client’s configuration.
4. Set `BONSAI_AGENT_TOKEN` in the environment of the client process. Copy the matching configuration from Agent into [Codex](https://developers.openai.com/codex/mcp/) or [Claude Code](https://code.claude.com/docs/en/mcp), then restart the client. The hosted transport uses Streamable HTTP at `/mcp` with the issued bearer token. Keep the workspace token out of agent settings.

Call `get_context` to inspect the snapshot. When both market and strategy are bound, call `backtest_strategy` with `{}`. Otherwise supply the missing strategy or a pool selected via `search_markets`. An optional `timeframe` overrides the default interval. New connections inherit the Studio period. Existing credentials default to `recent`. Market discovery is public. Private bots, decisions, control commands, and simulations are limited to the bound market and strategy. Changes in Studio do not modify existing snapshots. Revoke old credentials from Agent.

The optional `history` string is shared by the `GET /v1/candles` query, `POST /v1/backtests` body, agent target and `backtest_strategy` arguments. Pass `recent`, `1d` through `30d`, or dates like `2025-01-01..2025-01-30`. The candles endpoint returns JSON by default. With `Accept: application/x-ndjson`, it streams progress records with `loaded` and `total`, followed by the completed response or an `error` record.

The local stdio adapter remains available via `node packages/mcp/src/index.js` with `TAILSMITH_API_URL` and `TAILSMITH_API_TOKEN`. Agent tokens cannot issue credentials or execute real transactions.

## CoinGecko and Solana

CoinGecko provides real Solana pool OHLCV. Backend-only keys never enter the web bundle. The current Solana integration uses onchain pool data; wallet authentication and signed swaps are still pending. Configure `COINGECKO_API_KEY` for data; without it, market requests and bot processing fail explicitly.

## Simulation semantics

Historical signals fill at the next candle open. Forward paper signals fill at the next observed completed candle price. Both model 30 bps fees and 50 bps slippage; these are assumptions, not executable Jupiter quotes. Zero-volume candles do not fill. A missed interval cancels pending forward intents rather than fabricating backfilled trades. Indicators need warm-up. No historical liquidity filter is claimed.

Bot state and decision insertion commit atomically under a PostgreSQL row lock. Candle identifiers prevent duplicate decisions. Initial paper balance is $10,000 virtual USD. Bot strategies are immutable snapshots in this iteration; create a new bot to change them. API access currently supports a single operator workspace with scoped agent tokens, not public multi-user wallet authentication.

## Tests

`yarn test` runs engine, market data and authentication tests. Set `TEST_DATABASE_URL` to a dedicated test database to also run real PostgreSQL/API/MCP integration coverage. Never use a production database for integration tests. The test creates and deletes its own records and launches an API on localhost:14567. `yarn build` validates the frontend.

Run `yarn playwright install chromium` once, then `yarn test:web` for Studio and public discovery checks, or `yarn test:charts` for just the chart suite. The tests use deterministic candles and need no CoinGecko key. They launch a web server on port 3145 unless `CHART_TEST_URL` points to an existing Studio server with an API URL configured.

To check the chart in WebKit, run `yarn playwright install webkit` and `yarn test:charts --browser=webkit`. The multi-touch gesture test runs in Chromium because it uses the Chrome DevTools Protocol.

## Search, sharing and AI readers

Studio (`/`) and the backtesting guide (`/guide`) are the two public pages in `/sitemap.xml`. Studio tabs, tokens, pool queries and simulation results have no separate public URLs. Both pages render their titles, descriptions, canonical links, Open Graph and X cards, and Schema.org JSON-LD at build time. The guide also works without JavaScript.

Set `SITE_URL` to the public web origin in Vercel or `apps/web/.env.local` before building if it differs from `https://tailsmith.vercel.app`. Use that same public origin for preview builds. Non-production Vercel builds send `noindex, nofollow` in the HTML and omit the sitemap from `/robots.txt`. Crawlers can read those directives. The separate Railway API discourages crawling with its own `/robots.txt` and sends `X-Robots-Tag` on responses.

For optional site verification, set `GOOGLE_SITE_VERIFICATION` and `BING_SITE_VERIFICATION` to the public `content` values from [Google Search Console](https://support.google.com/webmasters/answer/9008080) and [Bing Webmaster Tools](https://www.bing.com/webmasters/). Rebuild, verify the homepage tags and submit `/sitemap.xml` for the public origin.

The [guide content](apps/web/app/guide/content.js) supplies the visible answers, structured FAQ and `/llms-full.txt`. The short [llms.txt](https://llmstxt.org/) index links to the public sources. Run `yarn assets` after changing the artwork or share card copy to regenerate the PNG previews, browser icons and install icons in `apps/web/public` with local Chromium. Commit the generated files with their source.

## Hosting

The [public web app](https://tailsmith.vercel.app) uses the [Railway API](https://tailsmith-api-production.up.railway.app/health). Web Analytics is enabled.

Vercel uses `apps/web` as root. Its checked-in configuration installs with `cd ../.. && yarn install --frozen-lockfile` and builds with `yarn build`. `NEXT_PUBLIC_API_URL` points to the Railway API. Git production branch: `sacred`.

Railway hosts the API, worker, and Postgres with Railpack; no local Docker is required. Both services run `yarn start`: set `TAILSMITH_SERVICE=api` for API (migrations run at startup), and `TAILSMITH_SERVICE=worker` for the worker. Both need `DATABASE_URL` referencing the Railway private Postgres URL, `COINGECKO_API_KEY`, inline `DATABASE_SSL_CA`, and `DATABASE_SSL_SERVERNAME=postgres.railway.internal`; API also needs `API_TOKEN` and `WEB_ORIGIN=https://tailsmith.vercel.app`. `/health` reports database connectivity and worker heartbeat.

### Release checks

1. Deploy the Railway API first with `railway up --service tailsmith-api --environment production` from the project root. Name the service explicitly because the CLI may be linked to the worker. Deploy the worker separately when shared market or simulation code changes.
2. Check `/health` for a connected database and a recent worker heartbeat. Test `/v1/pools?q=JUP`, a 7D or 30D backtest and a scoped MCP connection. A candles request for a valid pool with `history=31d` should return HTTP 400. Older API releases can silently return Recent instead.
3. A push to `sacred` publishes the frontend through Vercel. Check both public pages, their share images, the sitemap, robots rules and Markdown on the public domain. Verify the canonical URLs and indexing directives before submitting the sitemap.

## Remaining scope

The next checks are to verify a forward paper fill on fresh candles and confirm it survives a worker restart without duplication. Saving independent historical runs would let users revisit a result with the exact strategy, market, candles and assumptions that produced it.

Wallet sign-in, signed swaps, additional indicators and templates, and executable paper quotes remain open. The app is not yet submission-ready.
