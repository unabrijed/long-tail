# Tailsmith

Solana strategy workbench with historical simulation, persistent paper bots, and Claude/Codex controls. Real-money execution is not implemented.

## Development — no Docker required

Use Node 22+ and `npm ci`. Copy `.env.example` to `.env` and configure Railway Postgres `DATABASE_PUBLIC_URL` as local `DATABASE_URL`, a random `API_TOKEN`, and your CoinGecko Analyst key. Keep `.env` private.

For local TLS, set `DATABASE_SSL_CA_FILE` to the database root CA retrieved through authenticated Railway SSH and `DATABASE_SSL_SERVERNAME=postgres.railway.internal`. The app verifies the certificate chain and certified internal hostname through the public TCP proxy. The current checkout is already configured in ignored `.env` and `.local/`.

Run `npm run migrate`, then `npm run api`, `npm run worker`, and `npm run dev` in separate terminals. Local web runs on port 3000 and API on 4000. The worker remains alive independently of the browser.

In Studio, load a Solana pool address and edit the strategy JSON. In Bots, enter your workspace token (held only in component memory), create a stopped bot, and start it. Refresh to inspect balances and decisions. Pause and stop cancel pending intents and preserve positions; they do not liquidate.

## Agent connection

In Agent, use the operator token to issue a scoped credential. Copy the displayed MCP configuration into Claude or Codex, replacing the repository path and token. Run with a Node executable on your PATH. Tools validate strategies, run historical tests, create/control paper bots, list positions, and inspect decisions. Revoked tokens stop working immediately. Agent tokens cannot issue other tokens or execute real transactions.

## CoinGecko and Solana

CoinGecko provides real Solana pool OHLCV. Backend-only keys never enter the web bundle. The current Solana integration uses onchain pool data; wallet authentication and signed swaps are still pending. Configure `COINGECKO_API_KEY` for data; without it, market requests and bot processing fail explicitly.

## Simulation semantics

Historical signals fill at the next candle open. Forward paper signals fill at the next observed completed candle price. Both model 30 bps fees and 50 bps slippage; these are assumptions, not executable Jupiter quotes. Zero-volume candles do not fill. A missed interval cancels pending forward intents rather than fabricating backfilled trades. Indicators need warm-up. No historical liquidity filter is claimed.

Bot state and decision insertion commit atomically under a PostgreSQL row lock. Candle identifiers prevent duplicate decisions. Initial paper balance is $10,000 virtual USD. Bot strategies are immutable snapshots in this iteration; create a new bot to change them. API access currently supports a single operator workspace with scoped agent tokens, not public multi-user wallet authentication.

## Tests

`npm test` runs engine and authentication tests. Set `TEST_DATABASE_URL` to a dedicated hosted test database to also run real PostgreSQL/API/MCP integration coverage. Never use a production database for integration tests. The test creates and deletes its own records and launches an API on localhost:14567. `npm run build` validates the frontend.

## Hosting

Vercel: use `apps/web` as root, set `NEXT_PUBLIC_API_URL` to the Railway API URL, and enable Web Analytics in the dashboard. The Analytics component is installed.

Railway: use Railpack (no local container tools). Provision Postgres. API start: `npm start --workspace @tailsmith/api`. Worker start override: `npm run worker --workspace @tailsmith/api`. Both need `DATABASE_URL` referencing the Railway private Postgres URL and `COINGECKO_API_KEY`; API also needs `API_TOKEN` and exact `WEB_ORIGIN`. Run migrations before the API. `/health` reports database connectivity and worker heartbeat.

## Remaining scope

Wallet sign-in, signed swaps, visual condition builder, additional indicators/templates, market discovery, independent historical-run persistence, executable paper quotes, browser QA, and production deployment remain. The app is not yet submission-ready.
