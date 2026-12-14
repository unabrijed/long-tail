# Working on Bonsai

Bonsai is a Solana strategy studio. Studio and the public agent demo share the historical backtest engine. The [paper worker](apps/api/src/paper.js) evaluates the same strategy rules as new candles close. Wallet swaps use real funds and have a separate execution path. Keep the existing `@tailsmith/*` workspace names and `TAILSMITH_*` settings compatible.

This file is for contributors. The public [agent guide](apps/web/app/agents/content.js) supplies the website at `/agents` and `/agents.md`.

## Get running

Use Node 22+ and Yarn Classic 1.22.22 from the repository root.

```sh
yarn install --frozen-lockfile
yarn dev
```

The Next.js app runs on `http://localhost:3000`. The public guides and discovery files work without credentials. For market data, follow the [local setup](README.md#local-setup) and run `yarn api` in a second terminal on port 4000. Keep the same hostname on both ports.

- The API and worker read the root `.env`. Next.js reads the web process environment and `apps/web/.env.local`.
- For an isolated account walkthrough, `yarn preview:workspaces --examples` starts a disposable PostgreSQL instance, worker and built web app. It needs PostgreSQL binaries and a CoinGecko key. Stopping it discards the preview database.
- Keep credentials, recovery codes, wallet keys and database URLs out of browser variables, logs, fixtures and commits. Check the target database before running `yarn migrate` or `yarn worker`.

## Find the right code

| Area | Start here |
| --- | --- |
| Candle intervals, indicators, validation and fill math | [packages/core/src](packages/core/src) |
| Fastify routes, persistence, market data and paper worker | [apps/api/src](apps/api/src) |
| MCP tool definitions, scopes and transport | [packages/mcp/src/tools.js](packages/mcp/src/tools.js) |
| Next.js routes, Studio and the same-origin API adapter | [apps/web/app](apps/web/app) |
| Canonicals, previews, robots, sitemap and Markdown | [site.js](apps/web/app/site.js), [guide content](apps/web/app/guide/content.js) and [agent content](apps/web/app/agents/content.js) |

Use JavaScript ES modules and follow the surrounding formatting. Keep shared calculations in core so the browser, API and MCP agree. Keep browser-only code out of static guide and metadata routes.

## Preserve these boundaries

- Use completed five-minute candles and complete UTC-aligned groups for longer periods. Historical signals fill at the next open. Forward paper orders use the next observed close and expire on a missed interval.
- The public MCP demo uses a separate registry with only `get_context` and `backtest_strategy`. Private MCP needs an issued agent credential. Preserve account ownership checks, scopes and bound targets.
- Simulations and automatic copies use virtual cash. Every real swap needs a separate wallet signature. Use the wallet fixtures for tests and keep real transactions out of development checks.
- Keep public answers, JSON-LD and Markdown in sync through the shared content. Use `SITE_URL` for canonical URLs, include only public HTML pages in the sitemap and keep preview builds marked `noindex`.

## Check changes

| Change | Run from the root |
| --- | --- |
| Engine, API, web units or staging | `yarn test` |
| Web build | `NEXT_PUBLIC_API_URL=/api yarn build` |
| Search, sharing or agent docs | `yarn test:web discovery.spec.js` |
| Interactive Studio | `yarn test:web` or `yarn test:charts` |
| Accounts, wallet or persistence | Set a disposable loopback `TEST_DATABASE_URL`, run `yarn test`, build with `NEXT_PUBLIC_API_URL=/api`, then run `yarn test:workspaces` |

Install browsers once with `yarn playwright install chromium webkit`. The browser tests use fixture data. PostgreSQL integration coverage skips when `TEST_DATABASE_URL` is unset. Regenerate changed share cards and icons with `yarn assets`. See [release checks](docs/release.md) before deploying.
