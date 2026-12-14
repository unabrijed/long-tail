# Three SOL/USDC examples

These examples use the [Orca SOL/USDC pool](https://www.geckoterminal.com/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE) and CoinGecko candles for **1–7 December 2026 UTC**. They demonstrate different rules in a historical simulation. None starts a bot or sends an order.

Open a strategy from the [trader profile](https://tradebonsai.vercel.app/#trader/unabrijed) and choose **Try in Studio**. To try the JSON files directly, open [Studio](https://tradebonsai.vercel.app/#demo-15m), select the matching interval, paste the file in **Strategy → JSON** and run the backtest.

| Rules | Interval | Entry | Exit |
| --- | --- | --- | --- |
| [RSI rebound](rsi-rebound.json) | 5m | Buy $100 when RSI falls below 30 and the position is flat. Wait three bars after a sale. | RSI above 65 or open P&L at or below −5%. |
| [Momentum window](momentum-window.json) | 15m | Buy $100 when RSI is at least 55 but below 70 and the position is flat. Wait four bars after a sale. | RSI below 45, RSI at least 75 or open P&L at or below −3%. |
| [Hourly scale-in](hourly-scale-in.json) | 1h | Add up to $50 on each bar with RSI at or below 40, up to $150 of marked exposure. Wait four bars after a sale. | RSI at least 58 or open P&L at or below −4%. |

## Recorded comparison

Each simulation starts with $10,000 in virtual cash. Signals use completed bars and fill at the next open when volume is positive. The model includes a 0.30% fee and 0.50% slippage on each side. Open positions are marked at the last close.

| Strategy | Bars | Fills | Fees | Net P&L | Maximum drawdown |
| --- | ---: | ---: | ---: | ---: | ---: |
| RSI rebound | 2,016 | 27 | $8.05 | −$30.01 | 0.32% |
| Momentum window | 672 | 26 | $7.76 | −$20.78 | 0.25% |
| Hourly scale-in | 168 | 24 | $3.12 | −$30.44 | 0.34% |

All three lost money during this week. The rules and bar sizes both vary, so the comparison cannot isolate the effect of changing just the interval. Results are historical and do not predict future performance.

The five-minute source data had SHA-256 digest `21a93992233bfdeb7acb7d03d98e5fe8c206d0c8259082189241f70620a3587a`. The [leaderboard](https://tradebonsai.vercel.app/#leaderboard) shows one qualifying result per trader per pool. The profile lists all published examples.
