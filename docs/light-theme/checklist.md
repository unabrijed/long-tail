# Bonsai product checks

## Check the public release without an account

1. Open the [15-minute example](https://tradebonsai.vercel.app/#demo-15m). Look for 672 bars. Switch to 5m and 1h and check for 2,016 and 168 bars respectively. Return to 15m, change **Order size** to 115 and select **Run backtest**. The result should change. Open **Decisions** and return to Studio.
2. Open [Traders](https://tradebonsai.vercel.app/#traders), [Leaderboard](https://tradebonsai.vercel.app/#leaderboard) and [Live](https://tradebonsai.vercel.app/#live). Each view should load even when nobody has published a qualifying strategy. In [Portfolio](https://tradebonsai.vercel.app/#portfolio), open **Create account** and close the form without submitting it.
3. Check [health](https://tradebonsai.vercel.app/api/health) twice, about a minute apart. Look for a connected database and a worker timestamp that advances and stays under two minutes old.

## First visit and return

Use the [local workspace preview](../../README.md#try-the-workspaces-locally) for account, wallet and paper trading checks. From the repository root, run `yarn preview:workspaces --examples` and keep it running. This creates a temporary PostgreSQL database. For the remaining email check, configure the public Privy app ID and use an authorized test email and an unfunded wallet.

1. Open [Portfolio](http://127.0.0.1:3148/#portfolio) and choose **Create account → Continue with email**. Enter the code in Privy. Confirm a Solana wallet appears. If you need **Create Solana wallet**, record that the manual fallback was needed.
2. Choose a handle and select **Sign and create account**. Check the site and handle on the sign-in message. Under **Wallet & recovery**, create a backup code and store it privately. The code restores Bonsai access only.
3. In the [leaderboard](http://127.0.0.1:3148/#leaderboard), open River’s strategy and choose **Clone strategy**. Check that it appears as **Private** in Portfolio.
4. Sign out, open a fresh browser session and sign in with the same email. Check the handle, wallet address and saved strategy. Investigate any second account prompt or change of wallet.
5. Optionally open **Studio → Swap** with the unfunded wallet. Check the pair and the insufficient balance message. Stop at the quote. Do not sign or submit a transaction.

When finished, press **Ctrl+C** to remove the preview database. A wallet created through Privy persists independently.

## Quick checks after changes

| Area | Action | Expected result |
| --- | --- | --- |
| [Studio](http://127.0.0.1:3148/) | Set the device to dark mode, open at 1,280 × 720 and toggle Indicators. | Canvas, inputs and menu stay light. Both Run backtest and Save run fit in the initial view with the default rules. |
| Phone | At 390 px wide, inspect a fill, then open Traders and Portfolio. | Fill details appear below the chart. Navigation fits and the page stays within the screen width. |
| Backtesting | Select Orca SOL/USDC, change the order size and run 5m, 15m and 1h. Open Decisions and return. | The chart and results use the selected interval. The chart retains its position. |
| [Paper copies](http://127.0.0.1:3148/#live) | Copy Moss with a $500 paper budget. Check Portfolio → Copies. | The copy starts flat and mirrors future fills at 5% of the $10,000 source size, subject to cash. Some intervals have no fills. Unfollowing leaves the copy running. Stop copying freezes it. |
| Accounts | Publish and start tracking from one test account. Clone and copy from another, then unpublish. | The public link stops working, the paper copy stops and the private clone remains. |
| Agent | Issue a read-only credential for one strategy and market. Test it and revoke it. | The connection works before revocation. Reusing the credential returns HTTP 401. |

## Production verification on 15 December 2026

At 02:35 IST the [public Studio](https://tradebonsai.vercel.app/) served the light theme. The database was connected and the worker heartbeat advanced. The account and community routes returned HTTP 200. Private library requests without a session returned HTTP 401. Privy email login and real swaps were disabled.

Chromium and WebKit passed the Studio and workspace checks with the device set to dark mode. Studio fit screens from 320 to 1,440 px wide. Both browsers also verified the agent comparison, public guides, share previews, icons, sitemap and Markdown. The production account check stopped at the sign-up form.

## Local and isolated verification

The [light build](README.md) passed a production build, 65 tests with PostgreSQL and 53 browser test runs. Chromium ran 25 web tests and WebKit ran 24. Both browsers also ran the account and wallet scenarios separately. Multi-touch injection ran only in Chromium.

The layout review covered 700 combinations across 50 widths from 320 to 1,920 px. The lowest measured contrast across 1,336 sampled text elements was 4.81:1. This sample excluded disabled controls. It does not certify overall accessibility.

Both browsers replayed live CoinGecko data across all three intervals, recomputed an edited strategy and returned from Decisions. The guides worked with JavaScript disabled. The public and local apps returned identical five-minute candles for 13 December UTC. A 30-day request returned 8,640 consecutive bars and a 31-day request returned HTTP 400.

Two disposable accounts verified saves, sign-in persistence, publishing, copying and unpublishing. River’s private clone survived reload and reopened with 672 fifteen-minute candles. A bot and a $500 paper copy processed the same fresh close. Pausing cleared the pending order. A scoped agent replayed two intervals, could not access wallet data and lost access after revocation.

The browser tests used wallet fixtures. The real email and return visit check remains open. No verification email was sent or real transaction signed or submitted. See the [Privy configuration](../../apps/web/app/privy.js) and [release checks](../release.md) before testing a deployment.
