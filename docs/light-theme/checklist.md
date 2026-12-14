# Bonsai product checks

## Check the public release without an account

1. Open the [15-minute example](https://tradebonsai.vercel.app/#demo-15m). Look for 672 bars. Switch to 5m and 1h and check for 2,016 and 168 bars respectively. Return to 15m, change **Order size** to 115 and select **Run backtest**. The result should change. Open **Decisions** and return to Studio.
2. Open [Traders](https://tradebonsai.vercel.app/#traders), [Leaderboard](https://tradebonsai.vercel.app/#leaderboard) and [Live](https://tradebonsai.vercel.app/#live). Each view should load even when nobody has published a qualifying strategy. In [Portfolio](https://tradebonsai.vercel.app/#portfolio), select **Sign in or create account**. Confirm that the dialog asks only for an email address. Close it without submitting.
3. Check [health](https://tradebonsai.vercel.app/api/health) twice, about a minute apart. Look for a connected database and a worker timestamp that advances and stays under two minutes old.

## First visit and return

Use the [local workspace preview](../../README.md#try-the-workspaces-locally) for account and paper trading checks. Set `PRIVY_EMAIL_APP_ID` for the API and allow the preview origin in Privy. Run `yarn preview:workspaces --examples` from the repository root. Keep the process running so the temporary database survives sign-out.

1. Open [Portfolio](http://127.0.0.1:3148/#portfolio) and select **Sign in or create account**. Enter an authorized test email, choose **Continue with email** and enter the six-digit code.
2. Check the assigned handle. Email sign-in should never request a password, a handle or wallet approval.
3. In the [leaderboard](http://127.0.0.1:3148/#leaderboard), open River’s strategy and choose **Clone strategy**. Check that it appears as **Private** in Portfolio.
4. Sign out, open a fresh browser session and sign in with the same email. Check the handle and saved strategy.
5. Under **Other sign-in options**, check that existing wallet and password accounts can still use their original login method. Use only the unfunded wallet fixtures for swap checks.

When finished, press **Ctrl+C** to remove the preview database. The Privy identity persists independently.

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

Before the passwordless update, at 02:35 IST the [public Studio](https://tradebonsai.vercel.app/) served the light theme. The database was connected and the worker heartbeat advanced. The account and community routes returned HTTP 200. Private library requests without a session returned HTTP 401. Privy email login and real swaps were disabled.

Chromium and WebKit passed the Studio and workspace checks with the device set to dark mode. Studio fit screens from 320 to 1,440 px wide. Both browsers also verified the agent comparison, public guides, share previews, icons, sitemap and Markdown. The production account check stopped at the sign-up form.

## Local and isolated verification

The [light build](README.md) passed a production build, 65 tests with PostgreSQL and 53 browser test runs. Chromium ran 25 web tests and WebKit ran 24. Both browsers also ran the account and wallet scenarios separately. Multi-touch injection ran only in Chromium.

The layout review covered 700 combinations across 50 widths from 320 to 1,920 px. The lowest measured contrast across 1,336 sampled text elements was 4.81:1. This sample excluded disabled controls. It does not certify overall accessibility.

Both browsers replayed live CoinGecko data across all three intervals, recomputed an edited strategy and returned from Decisions. The guides worked with JavaScript disabled. The public and local apps returned identical five-minute candles for 13 December UTC. A 30-day request returned 8,640 consecutive bars and a 31-day request returned HTTP 400.

Two disposable accounts verified saves, sign-in persistence, publishing, copying and unpublishing. River’s private clone survived reload and reopened with 672 fifteen-minute candles. A bot and a $500 paper copy processed the same fresh close. Pausing cleared the pending order. A scoped agent replayed two intervals, could not access wallet data and lost access after revocation.

The passwordless tests use the real Privy React SDK with simulated email responses and locally signed test tokens. They verify an invalid code, a private save, sign-out and a return to the same workspace. Real inbox delivery remains a manual check. Wallet tests use fixtures. See [release checks](../release.md).
