# YouTube upload copy

## Title

What happens when one trading rule changes? | Bonsai guided demo

## Description

What changes when you adjust just one strategy rule?

In this Bonsai walkthrough, we backtest SOL/USDC on Orca using one week of historical market data, then change only the RSI entry threshold—from below 30 to below 40. We compare the simulated fills, net P&L, and drawdown, then inspect the last buy from its signal to its simulated fill.

**This historical example:**
• RSI below 30: 13 simulated fills, −$31.02 net P&L
• RSI below 40: 23 simulated fills, −$41.10 net P&L
• Same 672 completed 15-minute candles, exits, fees, and slippage

The signal uses the previous completed candle. The backtest simulates a fill at the next open with configured slippage and fees. In this run, the last buy had an RSI reading of 37.32, a next open of $61.44, a simulated fill of $61.75, and a $0.30 fee.

Try the guided demo: https://tradebonsai.vercel.app/#demo
Explore Bonsai: https://tradebonsai.vercel.app/

**Chapters**
00:00 One rule, a different result
00:05 The market history
00:19 The baseline rule
00:32 Change the RSI threshold
00:45 Compare the results
00:57 Inspect the simulated buy
01:11 Try another threshold in Studio

This video shows a historical backtest using virtual cash. It is for product demonstration and education only. It is not a forecast or financial advice. No wallet is connected and no trade is placed.

#Solana #Backtesting #CryptoTrading
