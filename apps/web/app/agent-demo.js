'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Play, RotateCw } from 'lucide-react';
import { defaultMarket, demoHistory, template } from '@tailsmith/core';
import { TokenIcon } from './pool-picker';
import { Attribution } from './attribution';
import { ActionButton } from './loaders';
import { compareDemo } from './mcp';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const stamp = (time) => new Date(time).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const week = demoHistory.split('..').map((date) => new Date(date));
const dateLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  year: 'numeric',
  day: 'numeric',
}).formatRange(...week);

function Comparison({ runs }) {
  const [a, b] = runs;
  const rows = [
    ['Completed bars', (r) => r.context.candleCount.toLocaleString('en-US')],
    ['Net P&L', (r) => usd.format(r.summary.netPnl)],
    ['Max drawdown', (r) => r.summary.maxDrawdown.toFixed(3) + '%'],
    ['Simulated fills', (r) => r.fillCount],
    ['Total fees', (r) => usd.format(r.totalFeesUsd)],
  ];
  const { capital, feeBps, slippageBps } = a.assumptions;
  return (
    <div className="demoReport" data-nosnippet="">
      <p className="verified">
        <Check /> Same {a.context.inputCandleCount.toLocaleString('en-US')} source candles verified
      </p>
      <table aria-label="Interval comparison">
        <thead>
          <tr>
            <th scope="col">Simulation</th>
            {[a, b].map(({ context }) => (
              <th key={context.timeframe} scope="col">
                <a
                  href={'/#demo-' + context.timeframe}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={'Open ' + context.timeframe + ' in Studio'}
                >
                  {context.timeframe} <ArrowUpRight />
                </a>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {runs.map((run) => (
                <td
                  key={run.context.timeframe}
                  className={label === 'Net P&L' ? (run.summary.netPnl < 0 ? 'down' : 'up') : undefined}
                >
                  {value(run)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {usd.format(capital)} virtual capital · {feeBps / 100}% fee · {slippageBps / 100}% slippage per fill.
        P&amp;L includes open positions.
      </p>
      <a href="#demo">Test a different RSI rule in the guided demo <ArrowUpRight /></a>
      <details>
        <summary>Inspect evidence</summary>
        {runs.map(({ context, lastExecution }) => (
          <div className="demoEvidence" key={context.timeframe}>
            <h3>{context.timeframe} · Last simulated fill</h3>
            {lastExecution ? (
              <>
                <p>
                  {lastExecution.reason} at the close of the bar starting{' '}
                  {stamp(lastExecution.signalTime * 1000)}.
                </p>
                <p>
                  {lastExecution.fill.side === 'buy' ? 'Buy' : 'Sell'} at{' '}
                  {stamp(lastExecution.fill.time * 1000)} · Open {usd.format(lastExecution.nextOpen)} · Fill{' '}
                  {usd.format(lastExecution.fill.price)} · Fee {usd.format(lastExecution.fill.fee)}.
                </p>
              </>
            ) : (
              <p>No simulated fills.</p>
            )}
          </div>
        ))}
        <p>Five-minute candles fetched {stamp(a.context.fetchedAt)} · SHA-256 of the source candles</p>
        <code>{a.context.inputSha256}</code>
        <a href={a.context.poolUrl} target="_blank" rel="noreferrer">
          View pool on GeckoTerminal <ArrowUpRight />
        </a>
      </details>
    </div>
  );
}

export function Demo({ children }) {
  const [progress, setProgress] = useState('');
  const [runs, setRuns] = useState(null);
  const [error, setError] = useState('');
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  async function run() {
    const controller = new AbortController();
    request.current = controller;
    setProgress('Checking scope');
    setError('');
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]);
      const next = await compareDemo(signal, setProgress);
      if (!controller.signal.aborted) setRuns(next);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e.name === 'TimeoutError' ? 'The comparison timed out. Please retry.' : e.message);
    } finally {
      if (!controller.signal.aborted) setProgress('');
    }
  }
  return (
    <>
      <div className="demoIntro">
        <h1>Try the agent</h1>
        <p>
          Which interval had less drawdown? Ask Claude Code or Codex to compare two Solana backtests, then
          check the numbers here.
        </p>
      </div>
      <div className="workspace demo">
        <section className="panel">
          <div className="panelHead">
            <h2>
              <TokenIcon name={defaultMarket.name} /> {defaultMarket.name} <small>{defaultMarket.dex}</small>
            </h2>
            <span>{template.name}</span>
          </div>
          <div className="row">
            <h3>{dateLabel} · UTC</h3>
            <Attribution />
          </div>
          <p>
            Run the same MCP tools in your browser to compare 5m and 15m candles. Your AI client writes the
            analysis.
          </p>
          <ActionButton className={runs ? 'outline' : 'primary'} pending={progress} onClick={run}>
            {runs ? (
              <>
                <RotateCw /> Run again
              </>
            ) : (
              <>
                <Play /> Run comparison
              </>
            )}
          </ActionButton>
          {error && (
            <p role="alert">
              {error}
              {runs && ' Showing the previous comparison.'}
            </p>
          )}
          <div aria-live="polite">{runs && <Comparison runs={runs} />}</div>
        </section>
        {children}
      </div>
    </>
  );
}
