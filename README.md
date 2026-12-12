# Bonsai

Solana strategy workbench with historical simulation, persistent paper bots, and Claude/Codex controls. Real-money execution is not implemented.

## Development — no Docker required

The existing `@tailsmith` package scope, `TAILSMITH_*` environment variables and hosting URLs remain in use for compatibility.

Use Node 22+ and `npm ci`. Copy `.env.example` to `.env` and configure Railway Postgres `DATABASE_PUBLIC_URL` as local `DATABASE_URL`, a random `API_TOKEN`, and your CoinGecko Analyst key. Keep `.env` private.

For local TLS, set `DATABASE_SSL_CA_FILE` to the database root CA retrieved through authenticated Railway SSH and `DATABASE_SSL_SERVERNAME=postgres.railway.internal`. The app verifies the certificate chain and certified internal hostname through the public TCP proxy. The current checkout is already configured in ignored `.env` and `.local/`.

Run `npm run migrate`, then `npm run api`, `npm run worker`, and `npm run dev` in separate terminals. Local web runs on port 3000 and API on 4000. The worker remains alive independently of the browser.

Studio opens with the SOL/USDC market on Orca and a historical simulation of the RSI recovery strategy. Select the pair, press `/`, or open Discover to find another market. Search by ticker (`JUP`, `bonk`, `$WIF`) or pair (`SOL/USDC`). Choose a row, or press Enter when all exact ticker matches share a token mint. If different tokens use the same ticker, open the info button to check the mint and copy the pool address. Direct address input also works.

Use Builder to edit the order size, exposure limit and entry or exit rules. Use JSON for nested conditions. Choose **Run backtest** to see performance, fills and decisions. The chart can group candles into 15-minute or hourly bars. Tests always use the full five-minute history.

In Bots, enter your workspace token (held only in component memory), create a stopped bot, and start it. Refresh to inspect balances and decisions. Pause and stop cancel pending intents and preserve positions without liquidating them.

## Agent connection

In Agent, use the operator token to issue a scoped credential. Copy the displayed MCP configuration into Claude or Codex, replacing the repository path and token. Run with a Node executable on your PATH. Tools validate strategies, run historical tests, create/control paper bots, list positions, and inspect decisions. Revoked tokens stop working immediately. Agent tokens cannot issue other tokens or execute real transactions.

## CoinGecko and Solana

CoinGecko provides real Solana pool OHLCV. Backend-only keys never enter the web bundle. The current Solana integration uses onchain pool data; wallet authentication and signed swaps are still pending. Configure `COINGECKO_API_KEY` for data; without it, market requests and bot processing fail explicitly.

## Simulation semantics

Historical signals fill at the next candle open. Forward paper signals fill at the next observed completed candle price. Both model 30 bps fees and 50 bps slippage; these are assumptions, not executable Jupiter quotes. Zero-volume candles do not fill. A missed interval cancels pending forward intents rather than fabricating backfilled trades. Indicators need warm-up. No historical liquidity filter is claimed.

Bot state and decision insertion commit atomically under a PostgreSQL row lock. Candle identifiers prevent duplicate decisions. Initial paper balance is $10,000 virtual USD. Bot strategies are immutable snapshots in this iteration; create a new bot to change them. API access currently supports a single operator workspace with scoped agent tokens, not public multi-user wallet authentication.

## Tests

`npm test` runs engine, market data and authentication tests. Set `TEST_DATABASE_URL` to a dedicated test database to also run real PostgreSQL/API/MCP integration coverage. Never use a production database for integration tests. The test creates and deletes its own records and launches an API on localhost:14567. `npm run build` validates the frontend.

## Hosting

Testing preview: https://tailsmith.vercel.app (Vercel authentication required). API: https://tailsmith-api-production.up.railway.app. Web Analytics is enabled.

Vercel uses `apps/web` as root, `cd ../.. && npm ci` to install, and `npm run build` to build. `NEXT_PUBLIC_API_URL` points to the Railway API. Git production branch: `sacred`.

Railway hosts the API, worker, and Postgres with Railpack; no local Docker is required. Both services run `npm start`: set `TAILSMITH_SERVICE=api` for API (migrations run at startup), and `TAILSMITH_SERVICE=worker` for the worker. Both need `DATABASE_URL` referencing the Railway private Postgres URL, `COINGECKO_API_KEY`, inline `DATABASE_SSL_CA`, and `DATABASE_SSL_SERVERNAME=postgres.railway.internal`; API also needs `API_TOKEN` and `WEB_ORIGIN=https://tailsmith.vercel.app`. `/health` reports database connectivity and worker heartbeat.

To test: sign into the protected Vercel preview, load a Solana pool in Studio, and run the historical test. In Bots, enter the `API_TOKEN` from your private local `.env`, create a paper bot, then start it. Stop it when finished. Tokens remain in memory and must be entered again after reload. No real wallet trades are enabled.

Deployment verification: all 11 tests passed against the dedicated test database; live health, authentication, CORS, and CoinGecko candle retrieval passed. The hosted preview needs a fresh deployment to exercise the new Studio and market discovery flow.

## Remaining scope

Wallet sign-in, signed swaps, additional indicators/templates, independent historical-run persistence, executable paper quotes and live paper-fill verification remain. The app is not yet submission-ready.
