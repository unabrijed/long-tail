'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, MoveHorizontal, Play, RotateCcw, ScanLine, Terminal, X } from 'lucide-react';
import { backtest, candlesAt, defaultMarket, demoHistory, periods, template } from '@tailsmith/core';
import { strategyIndicators } from './chart-data';
import { loadHistory } from './history';
import { Loading } from './loaders';
import { Plot } from './plot';
import { TokenIcon } from './pool-picker';
import './guided-demo.css';

const timeframe = '15m';
const [start, last] = demoHistory.split('..').map((date) => Date.parse(date) / 1000);
const count = (last + 86400 - start) / periods['5m'];
const dates = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});
const stamp = (seconds) => new Date(seconds * 1000).toISOString().slice(5, 16).replace('T', ' ');
const usd = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const baseline = template.entry.all[0].value;

// Generated locally and kept out of Studio, saved runs and the public MCP comparison.
function practiceBars() {
  let close = 100;
  const candles = Array.from({ length: count }, (_, i) => {
    const open = close;
    close = 100 + 3 * Math.sin(i / 43) + Math.sin(i / 12) + 0.4 * Math.cos(i * 1.3);
    return [start + i * 300, open, Math.max(open, close) + 0.1, Math.min(open, close) - 0.1, close, 100];
  });
  return candlesAt(candles, timeframe);
}

async function historicalWeek(signal) {
  const data = await loadHistory(defaultMarket.address, demoHistory, signal, () => {});
  if (
    data.partial ||
    data.candles.length !== count ||
    data.candles.some(([time], i) => time !== start + i * periods['5m'])
  )
    throw Error('Missing candles');
  const bars = candlesAt(data.candles, timeframe);
  // Validate the inputs with the same engine that will run the edited rule.
  return { data, bars, original: backtest(template, bars) };
}

function Comparison({ original, edited, threshold }) {
  const rows = [
    ['Net P&L', (run) => usd(run.summary.netPnl)],
    ['Max drawdown', (run) => run.summary.maxDrawdown.toFixed(3) + '%'],
    ['Simulated fills', (run) => run.fills.length],
    ['Fees', (run) => usd(run.fills.reduce((sum, fill) => sum + fill.fee, 0))],
  ];
  return (
    <table aria-label="Backtest results">
      <thead>
        <tr>
          <th scope="col">Entry rule</th>
          <th scope="col">RSI &lt; {baseline}</th>
          {edited && <th scope="col">RSI &lt; {threshold}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, format]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{format(original)}</td>
            {edited && <td>{format(edited)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Experiment({ week, openStudio }) {
  const { bars, data, original } = week;
  const [started, setStarted] = useState(false);
  const [threshold, setThreshold] = useState(40);
  const [edited, setEdited] = useState(null);
  const [plot, setPlot] = useState(null);
  const chart = useRef(null);
  const step = edited ? 3 : started ? 2 : 1;
  const result = edited?.result || (started ? original : null);
  const strategy = edited?.strategy || template;
  const { defaults, thresholds } = useMemo(() => strategyIndicators(strategy), [strategy]);
  const buy = result?.fills.findLast((fill) => fill.side === 'buy');
  const index = buy && bars.findIndex(([time]) => time === buy.time);
  const signal = buy && result.decisions[index - 1];
  const difference = edited && result.summary.netPnl - original.summary.netPnl;

  function compare() {
    const next = structuredClone(template);
    next.entry.all[0].value = threshold;
    setEdited({ strategy: next, result: backtest(next, bars) });
    plot?.fit();
  }
  function trace() {
    plot.jump(buy.time);
    chart.current.scrollIntoView({ block: 'nearest' });
  }
  function reset() {
    setStarted(false);
    setThreshold(40);
    setEdited(null);
    plot?.fit();
  }

  return (
    <div className="experiment">
      <section className="panel instructions" aria-label="Demo steps">
        <div className="row">
          <strong>
            {!data && 'Practice · '}Step {step} of 3
          </strong>
          {started && (
            <button onClick={reset}>
              <RotateCcw /> Start over
            </button>
          )}
        </div>
        <div className="stepTrack" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <i key={n} className={n <= step ? 'filled' : ''} />
          ))}
        </div>
        <div aria-live="polite">
          {!started ? (
            <>
              <h2>Run the original rule</h2>
              <p>Start with $10,000 in virtual cash. Test one week of 15-minute SOL/USDC candles.</p>
              <dl>
                <dt>Buy $100</dt>
                <dd>When RSI falls below {baseline} and you hold no SOL. Wait three bars after a sale.</dd>
                <dt>Sell the position</dt>
                <dd>When RSI rises above 65 or the open position loses at least 5%.</dd>
              </dl>
              <p>
                The relative strength index (RSI) measures momentum. A higher threshold allows more buys. Will
                that help after costs?
              </p>
            </>
          ) : (
            <>
              <h2>{edited ? 'Compare the two runs' : 'Change one rule'}</h2>
              <Comparison original={original} edited={edited?.result} threshold={threshold} />
              {!edited ? (
                <>
                  <p>
                    Try 40 to allow earlier entries, or 20 to be more selective. Both runs use the same
                    candles, exits and costs.
                  </p>
                  <fieldset>
                    <legend>Buy when RSI is below</legend>
                    <div className="switch">
                      {[20, 35, 40].map((value) => (
                        <button
                          key={value}
                          aria-pressed={threshold === value}
                          onClick={() => setThreshold(value)}
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </>
              ) : (
                <>
                  <p>
                    With RSI below {threshold}, net P&amp;L was{' '}
                    {Math.abs(difference) < 0.005
                      ? 'unchanged to the cent'
                      : usd(Math.abs(difference)) + (difference > 0 ? ' higher' : ' lower')}
                    . Both runs include fees and open positions.
                  </p>
                  {buy ? (
                    <p>
                      <b>Last buy · {stamp(buy.time)} UTC</b>
                      <br />
                      RSI was {signal.context.rsi.toFixed(2)} at the previous close. The next bar opened at{' '}
                      {usd(bars[index][1])}. With slippage, you paid {usd(buy.price)} per SOL plus a{' '}
                      {usd(buy.fee)} fee.
                    </p>
                  ) : (
                    <p>No buys filled under this rule. Try a higher threshold to allow more entries.</p>
                  )}
                </>
              )}
            </>
          )}
        </div>
        <div className="experimentActions">
          {!started ? (
            <button
              className="primary"
              onClick={() => {
                setStarted(true);
                plot?.fit();
              }}
            >
              <Play /> Run baseline
            </button>
          ) : !edited ? (
            <button className="primary" onClick={compare}>
              Compare runs <ArrowRight />
            </button>
          ) : (
            <>
              {buy && (
                <button className="outline" disabled={!plot} onClick={trace}>
                  <ScanLine /> Show buy on chart
                </button>
              )}
              <button className={buy ? '' : 'primary'} onClick={() => setEdited(null)}>
                Try another threshold
              </button>
              {data && (
                <button className="primary" onClick={() => openStudio({ data, strategy, timeframe })}>
                  Open in Studio <ArrowRight />
                </button>
              )}
            </>
          )}
        </div>
      </section>
      <section className="panel chart" ref={chart} aria-label="Demo chart">
        <div className="panelHead">
          <h2>
            <TokenIcon name={defaultMarket.name} />
            {defaultMarket.name} <small>{data ? defaultMarket.dex : 'Synthetic'}</small>
          </h2>
          <button disabled={!plot} onClick={() => plot.fit()}>
            <MoveHorizontal /> Fit week
          </button>
        </div>
        <div className="row experimentSource">
          <span>
            {data
              ? dates.formatRange(start * 1000, last * 1000) + ' UTC'
              : 'Practice data · Generated prices'}
          </span>
          <span>
            {bars.length} × {timeframe}
          </span>
        </div>
        <Plot
          plotRef={setPlot}
          bars={bars}
          identity="guided"
          result={result}
          visible={defaults}
          thresholds={thresholds}
          interval={timeframe}
        />
        <div className="model">
          {started ? (
            <>RSI &lt; {strategy.entry.all[0].value} · Green arrows mark buys and red arrows mark sells. </>
          ) : null}
          Orders fill at the next open only if that bar has volume. Each fill includes a 0.30% fee and 0.50%
          slippage.
        </div>
      </section>
    </div>
  );
}

export default function GuidedDemo({ exit, openStudio }) {
  const [week, setWeek] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30000)]);
    historicalWeek(signal).then(
      (value) => {
        if (!request.signal.aborted) setWeek(value);
      },
      () => {
        if (!request.signal.aborted) setFailed(true);
      },
    );
    return () => request.abort();
  }, [attempt]);

  return (
    <div className="guided" data-nosnippet="">
      <div className="row guidedTitle">
        <div>
          <h1>Test a trading rule</h1>
          <p>Guided demo · 2 minutes · No account or wallet needed</p>
        </div>
        <button onClick={exit}>
          <X /> Exit demo
        </button>
      </div>
      {week ? (
        <Experiment week={week} openStudio={openStudio} />
      ) : (
        <div className="panel empty">
          {failed ? (
            <>
              <h2>We couldn’t load a complete week</h2>
              <p>
                Retry CoinGecko or run the same experiment with generated prices. Practice runs stay in this
                demo.
              </p>
              <button
                className="primary"
                onClick={() => {
                  const bars = practiceBars();
                  setWeek({ bars, original: backtest(template, bars) });
                }}
              >
                Use practice data
              </button>
              <button
                onClick={() => {
                  setFailed(false);
                  setAttempt(attempt + 1);
                }}
              >
                Retry CoinGecko
              </button>
            </>
          ) : (
            <Loading emblem>Loading one week of SOL/USDC candles</Loading>
          )}
        </div>
      )}
      <a className="agentNext" href="#agent">
        <Terminal /> Try the agent <span>Compare the original rule on 5m and 15m CoinGecko candles.</span>
        <ArrowRight />
      </a>
    </div>
  );
}
