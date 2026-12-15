'use client';
import { useState, useRef, useEffect, useMemo, useImperativeHandle } from 'react';
import {
  ChartCandlestick,
  ChartLine,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  ChevronsLeft,
  ChevronsRight,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  X,
  ChevronDown,
  RefreshCw,
  ChartSpline,
  ArrowRight,
  Activity,
  ArrowLeftRight,
} from 'lucide-react';
import { periods } from '@tailsmith/core';
import { MarketInfo, TokenIcon, price, amount } from './pool-picker';
import { Loading, Skeleton } from './loaders';
import { Attribution } from './attribution';

import { HistoryControls, IndicatorMenu } from './chart-controls';
import { minimumBars, strategyIndicators } from './chart-data';
import { Plot } from './plot';
import { historyLabel } from './history';
import './chart.css';

const stamp = (t) => new Date(t * 1000).toISOString().slice(5, 16).replace('T', ' ');
const color = (positive) => (positive ? 'var(--green)' : 'var(--red)');
const usd = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

export function MarketChart({
  market,
  choose,
  swap,
  reload,
  busy,
  interval,
  change,
  bars,
  history,
  selectHistory,
  progress,
  cancel,
  loadError,
  retry,
  result,
  strategy,
  chartRef,
}) {
  const panel = useRef(null);
  const plot = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [studies, setStudies] = useState([]);
  const [overrides, setOverrides] = useState({});
  const { defaults, thresholds } = useMemo(() => strategyIndicators(strategy), [strategy]);
  const visible = useMemo(() => {
    const settings = { ...defaults, ...overrides };
    for (const [key, minimum] of Object.entries(minimumBars)) {
      if (bars.length < minimum) settings[key] = false;
    }
    return settings;
  }, [defaults, overrides, bars.length]);
  function toggle(key) {
    setOverrides((old) => ({ ...old, [key]: !visible[key] }));
  }
  useImperativeHandle(
    chartRef,
    () => ({
      showFill(fill) {
        if (!visible.trades) setOverrides((old) => ({ ...old, trades: true }));
        panel.current.scrollIntoView({ block: 'nearest' });
        requestAnimationFrame(() => plot.current?.jump(fill.time));
      },
    }),
    [visible.trades],
  );
  useEffect(() => {
    if (!expanded) return;
    const siblings = document.querySelectorAll('header, .studioIntro, .strategy, .resultBox, footer');
    siblings.forEach((node) => {
      node.inert = true;
    });
    function exit(event) {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setExpanded(false);
    }
    window.addEventListener('keydown', exit);
    return () => {
      siblings.forEach((node) => {
        node.inert = false;
      });
      window.removeEventListener('keydown', exit);
    };
  }, [expanded]);

  const { candles = [] } = market;
  const last = candles.at(-1);
  const fixed = history.includes('..');
  const day = candles.find((c) => c[0] === last[0] - 86400);
  const pct = day ? (last[4] / day[4] - 1) * 100 : null;
  return (
    <section
      className={'panel chart' + (expanded ? ' expandedChart' : '')}
      ref={panel}
      aria-label="Market chart"
    >
      <div className="quote">
        <button className="marketButton" onClick={choose}>
          <TokenIcon name={market.name} />
          <span>
            {market.name}
            <small>{market.dex}</small>
          </span>
          <ChevronDown />
        </button>
        {last ? (
          <div className="lastPrice">
            <strong>${price(last[4])}</strong>
            {fixed ? (
              <small>Historical close</small>
            ) : (
              day && (
                <small style={{ color: color(pct >= 0) }}>
                  {pct >= 0 ? '+' : ''}
                  {pct.toFixed(2)}% <span>24h</span>
                </small>
              )
            )}
          </div>
        ) : (
          <div className="lastPrice pendingPrice">
            <Skeleton width={78} height={17} />
            <Skeleton width={54} />
          </div>
        )}
        {!fixed && (!last || market.volume24hUsd != null) && (
          <div className="metric">
            <small>24h volume</small>
            {last ? amount(market.volume24hUsd) : <Skeleton width={58} height={14} />}
          </div>
        )}
        {!fixed && (!last || market.liquidityUsd != null) && (
          <div className="metric">
            <small>Liquidity</small>
            {last ? amount(market.liquidityUsd) : <Skeleton width={54} height={14} />}
          </div>
        )}
        <div className="quoteActions">
          <MarketInfo market={market} />
          {swap && !expanded && (
            <button
              className="openSwap outline"
              disabled={busy || !last}
              onClick={swap}
              title="Swap real tokens on Solana"
            >
              <ArrowLeftRight /> Swap
            </button>
          )}
        </div>
      </div>
      <div className="toolbar" role="group" aria-label="Chart tools">
        {Object.keys(periods).map((period) => (
          <button
            className="interval"
            key={period}
            aria-pressed={period === interval}
            onClick={() => change(period)}
          >
            {period}
          </button>
        ))}
        <span className="divider" />
        <button
          title="Candlesticks"
          aria-label="Candlesticks"
          aria-pressed={!visible.line}
          onClick={() => setOverrides({ ...overrides, line: false })}
        >
          <ChartCandlestick />
        </button>
        <button
          title="Line chart"
          aria-label="Line chart"
          aria-pressed={visible.line}
          onClick={() => setOverrides({ ...overrides, line: true })}
        >
          <ChartLine />
        </button>
        <span className="divider" />
        <IndicatorMenu
          visible={visible}
          barCount={bars.length}
          toggle={toggle}
          result={result}
          addStudy={(study) => setStudies((list) => [...list, study])}
          restore={() => {
            setOverrides({ line: visible.line });
            setStudies([]);
          }}
        />
        <button
          className="tradesToggle"
          title="Simulated fills"
          aria-label="Simulated fills"
          aria-pressed={visible.trades && !!result}
          disabled={!result}
          onClick={() => toggle('trades')}
        >
          <ArrowUpDown /> Fills
        </button>
        <span className="toolGap" />
        <button
          title="Fit history (Home)"
          aria-label="Fit history"
          disabled={!bars.length}
          onClick={() => plot.current?.fit()}
        >
          <MoveHorizontal />
          <span>Fit</span>
        </button>
        <button
          title="Go to latest (End)"
          aria-label="Go to latest"
          disabled={!bars.length}
          onClick={() => plot.current?.latest()}
        >
          <ChevronsRight />
          <span>Latest</span>
        </button>
        <span className="divider" />
        <button
          disabled={busy || !last}
          aria-busy={busy}
          title="Refresh market"
          aria-label="Refresh market"
          onClick={reload}
        >
          <RefreshCw />
        </button>
        <button
          title={expanded ? 'Exit fullscreen' : 'Fullscreen'}
          aria-label={expanded ? 'Exit fullscreen' : 'Fullscreen'}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      {loadError && (
        <div className="chartError" role="alert">
          {loadError} <button onClick={retry}>Retry</button>
        </div>
      )}
      {!last ? (
        <div className="plot pendingPlot">
          <Loading emblem>Loading price history</Loading>
        </div>
      ) : bars.length ? (
        <Plot
          plotRef={plot}
          bars={bars}
          interval={interval}
          identity={[market.address, history, interval].join('/')}
          visible={visible}
          result={result}
          thresholds={thresholds}
          studies={studies}
          changeStudy={(current, next) =>
            setStudies((list) =>
              next
                ? list.map((item) => (item === current ? next : item))
                : list.filter((item) => item !== current),
            )
          }
        />
      ) : (
        <p className="empty">No complete {interval} candles yet. Try a shorter interval.</p>
      )}
      {busy && progress && last ? (
        <div className="chartProgress">
          <Loading>
            {progress.selection === history ? 'Updating' : 'Loading ' + historyLabel(progress.selection)}
          </Loading>
          {!!progress.total && (
            <progress value={progress.loaded} max={progress.total} aria-label="Loading candles" />
          )}
          <button onClick={cancel}>
            <X /> Cancel
          </button>
        </div>
      ) : (
        <HistoryControls
          bars={bars}
          history={history}
          partial={market.partial}
          busy={busy || !last}
          select={selectHistory}
        />
      )}
      {expanded && <Attribution />}
    </section>
  );
}

const fillsPerPage = 50;

function FillHistory({ fills, jump }) {
  const [page, setPage] = useState(0);
  if (!fills.length)
    return (
      <div className="fills">
        <p>No simulated fills for this run.</p>
      </div>
    );

  // A month can have thousands of fills. Render just the page being inspected,
  // with the latest execution first, without reversing the entire result.
  const last = Math.ceil(fills.length / fillsPerPage) - 1;
  const current = Math.min(page, last);
  const offset = current * fillsPerPage;
  const end = fills.length - offset;
  const rows = fills.slice(Math.max(0, end - fillsPerPage), end).reverse();
  return (
    <>
      <div className="fills" key={current}>
        <table aria-label="Simulated fills">
          <thead>
            <tr>
              <th>Time (UTC)</th>
              <th>Side</th>
              <th>Price</th>
              <th>Quantity</th>
              <th>Fee</th>
              <th>Realized P&amp;L</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.time} onClick={() => jump(f)}>
                <td>
                  <button aria-label={'Show ' + f.side + ' at ' + stamp(f.time) + ' UTC on chart'}>
                    {stamp(f.time)} <ArrowRight />
                  </button>
                </td>
                <td className={f.side === 'buy' ? 'up' : 'down'}>{f.side}</td>
                <td>{price(f.price)}</td>
                <td>{price(f.quantity)}</td>
                <td>{usd(f.fee)}</td>
                <td>{f.pnl == null ? '—' : usd(f.pnl)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {last > 0 && (
        <div className="fillPages" role="group" aria-label="Fill history">
          <span>
            {offset + 1}–{offset + rows.length} of {fills.length.toLocaleString('en-US')}
          </span>
          <button
            aria-label="Newest fills"
            title="Newest fills"
            disabled={!current}
            onClick={() => setPage(0)}
          >
            <ChevronsLeft />
          </button>
          <button
            aria-label="Newer fills"
            title="Newer fills"
            disabled={!current}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft />
          </button>
          <button
            aria-label="Older fills"
            title="Older fills"
            disabled={current === last}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight />
          </button>
          <button
            aria-label="Oldest fills"
            title="Oldest fills"
            disabled={current === last}
            onClick={() => setPage(last)}
          >
            <ChevronsRight />
          </button>
        </div>
      )}
    </>
  );
}

export function Results({ result, inspect, count, interval, label, connect, pending, jump }) {
  const [tab, set] = useState('Performance');
  const summary = result?.summary;
  return (
    <section className="panel results" aria-busy={pending}>
      <div className="tabs">
        <button aria-pressed={tab === 'Performance'} onClick={() => set('Performance')}>
          <ChartSpline /> Performance
        </button>
        <button disabled={pending} aria-pressed={tab === 'Fills'} onClick={() => set('Fills')}>
          Fills {result?.fills.length ?? ''}
        </button>
        <button disabled={!result} onClick={inspect}>
          Decisions <ArrowRight />
        </button>
      </div>
      {pending ? (
        <>
          <div className="stats" aria-hidden="true">
            {['Net P&L', 'Max drawdown', 'Closed trades', 'Final equity'].map((title) => (
              <div key={title}>
                <small>{title}</small>
                <strong>
                  <Skeleton width={72} height={18} />
                </strong>
              </div>
            ))}
          </div>
          <div className="model">
            <Skeleton width="56%" />
          </div>
        </>
      ) : !result ? (
        <div className="empty">
          <Activity />
          {!label
            ? 'Select a market to test a strategy.'
            : count < 16
              ? 'Only ' +
                count +
                ' complete ' +
                interval +
                (count === 1 ? ' candle.' : ' candles.') +
                ' Choose a shorter interval or a market with at least 16 candles.'
              : 'Run a backtest to see simulated performance.'}
        </div>
      ) : tab === 'Performance' ? (
        <>
          <div className="stats">
            <div>
              <small>Net P&amp;L</small>
              <strong style={{ color: color(summary.netPnl >= 0) }}>{usd(summary.netPnl)}</strong>
            </div>
            <div>
              <small>Max drawdown</small>
              <strong>{summary.maxDrawdown.toFixed(2)}%</strong>
            </div>
            <div>
              <small>Closed trades</small>
              <strong>{summary.closedTrades}</strong>
            </div>
            <div>
              <small>Final equity</small>
              <strong>{usd(result.equity.at(-1).value)}</strong>
            </div>
          </div>
        </>
      ) : (
        <FillHistory fills={result.fills} jump={jump} />
      )}
      {result && (
        <div className="model">
          <span>
            {label} · {count} × {interval} · 0.30% fee · 0.50% slippage · Next open fills
          </span>
          <button onClick={connect}>
            Connect agent <ArrowRight />
          </button>
        </div>
      )}
    </section>
  );
}
