'use client';
import { useState, useRef, useEffect } from 'react';
import {
  ChartCandlestick,
  ChartLine,
  ChevronDown,
  RefreshCw,
  ChartSpline,
  ArrowRight,
  Activity,
} from 'lucide-react';
import { periods } from '@tailsmith/core';
import { MarketInfo, TokenIcon, price, amount } from './pool-picker';
import { Loading, Skeleton } from './loaders';

const timeLabel = (t) => new Date(t * 1000).toISOString().slice(11, 16);
const stamp = (t) => new Date(t * 1000).toISOString().slice(5, 16).replace('T', ' ');
const color = (positive) => (positive ? 'var(--green)' : 'var(--red)');
const usd = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
function Plot({ bars, interval, line }) {
  const box = useRef(null);
  const [size, setSize] = useState({ width: 800, height: 320 });
  const [cursor, point] = useState(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const w = Math.max(120, size.width - 88),
    h = Math.max(120, size.height - 30);
  const data = bars.slice(-Math.max(25, Math.floor(w / 7)));
  const high = Math.max(...data.map((c) => c[2])),
    low = Math.min(...data.map((c) => c[3]));
  const maxVolume = Math.max(1, ...data.map((c) => c[5]));
  const dy = high - low || high * 0.001;
  const stride = w / data.length;
  const x = (i) => (i + 0.5) * stride;
  const y = (n) => h * (0.11 + (0.65 * (high - n)) / dy);
  const last = data.at(-1)[4];
  const index = cursor == null ? null : Math.min(data.length - 1, Math.max(0, Math.floor(cursor / stride)));
  const current = data[index] || data.at(-1);
  const tint = color(last >= data.at(-1)[1]);
  const ticks = Math.max(2, Math.floor(w / 110));
  return (
    <div className="plot" ref={box}>
      <div className="ohlc">
        {index !== null && <span>{stamp(current[0])}</span>}
        {['O', 'H', 'L', 'C'].map((label, i) => (
          <span key={label}>
            {label} <b style={{ color: color(current[4] >= current[1]) }}>{price(current[i + 1])}</b>
          </span>
        ))}
        <span>Vol {amount(current[5])}</span>
      </div>
      <svg
        width="100%"
        height="100%"
        role="img"
        aria-label={interval + ' USD price and volume'}
        onPointerMove={(e) => point(e.clientX - e.currentTarget.getBoundingClientRect().left)}
        onPointerLeave={() => point(null)}
      >
        {Array.from({ length: 5 }, (_, i) => {
          const n = high - (dy * i) / 4;
          return (
            <g key={i}>
              <line x1={0} x2={w} y1={y(n)} y2={y(n)} className="guide" />
              {Math.abs(y(last) - y(n)) > 18 && (
                <text x={w + 10} y={y(n) + 4}>
                  {price(n)}
                </text>
              )}
            </g>
          );
        })}
        {Array.from({ length: ticks }, (_, i) => {
          const at = Math.floor(((i + 0.5) * data.length) / ticks);
          return (
            <g key={i}>
              <line className="guide" x1={x(at)} x2={x(at)} y1={25} y2={h} />
              <text x={x(at)} y={h + 19} textAnchor="middle">
                {interval === '1h' ? stamp(data[at][0]) : timeLabel(data[at][0])}
              </text>
            </g>
          );
        })}
        {data.map(([t, o, hi, lo, c, v], i) => {
          const fill = color(c >= o),
            bw = Math.min(14, stride * 0.72),
            volume = (v / maxVolume) * h * 0.18;
          return (
            <g key={t} fill={fill}>
              {!line && (
                <>
                  <line stroke={fill} x1={x(i)} x2={x(i)} y1={y(hi)} y2={y(lo)} />
                  <rect
                    x={x(i) - bw / 2}
                    y={y(Math.max(o, c))}
                    width={bw}
                    height={Math.max(1, Math.abs(y(c) - y(o)))}
                  />
                </>
              )}
              <rect x={x(i) - bw / 2} y={h - volume} width={bw} height={volume} opacity=".42" />
            </g>
          );
        })}
        {line && (
          <polyline
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            points={data.map((c, i) => x(i) + ',' + y(c[4])).join(' ')}
          />
        )}
        <line x1={0} x2={w} y1={y(last)} y2={y(last)} stroke={tint} strokeDasharray="3 4" opacity=".7" />
        <rect x={w} y={y(last) - 10} width="86" height="20" rx="3" fill={tint} />
        <text x={w + 43} textAnchor="middle" y={y(last) + 4} className="tag">
          {price(last)}
        </text>
        {index !== null && (
          <g stroke="var(--muted)" strokeDasharray="3 4">
            <line x1={x(index)} x2={x(index)} y1={24} y2={h} />
            <line x1={0} x2={w} y1={y(current[4])} y2={y(current[4])} />
          </g>
        )}
      </svg>
    </div>
  );
}

export function MarketChart({ market, choose, reload, busy, interval, change, bars }) {
  const [line, setLine] = useState(false);
  const { candles = [] } = market;
  const last = candles.at(-1);
  const day = candles.find((c) => c[0] === last[0] - 86400);
  const pct = day ? (last[4] / day[4] - 1) * 100 : null;
  return (
    <section className="panel chart">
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
            {day && (
              <small style={{ color: color(pct >= 0) }}>
                {pct >= 0 ? '+' : ''}
                {pct.toFixed(2)}% <span>24h</span>
              </small>
            )}
          </div>
        ) : (
          <div className="lastPrice pendingPrice">
            <Skeleton width={78} height={17} />
            <Skeleton width={54} />
          </div>
        )}
        {(!last || market.volume24hUsd != null) && (
          <div className="metric">
            <small>24h volume</small>
            {last ? amount(market.volume24hUsd) : <Skeleton width={58} height={14} />}
          </div>
        )}
        {(!last || market.liquidityUsd != null) && (
          <div className="metric">
            <small>Liquidity</small>
            {last ? amount(market.liquidityUsd) : <Skeleton width={54} height={14} />}
          </div>
        )}
        <MarketInfo market={market} />
      </div>
      <div className="toolbar">
        {Object.keys(periods).map((period) => (
          <button key={period} aria-pressed={period === interval} onClick={() => change(period)}>
            {period}
          </button>
        ))}
        <span className="divider" />
        <button
          title="Candlesticks"
          aria-label="Candlesticks"
          aria-pressed={!line}
          onClick={() => setLine(false)}
        >
          <ChartCandlestick />
        </button>
        <button title="Line chart" aria-label="Line chart" aria-pressed={line} onClick={() => setLine(true)}>
          <ChartLine />
        </button>
        <small>
          {!last ? (
            <Skeleton width={56} />
          ) : busy ? (
            <Loading>Updating</Loading>
          ) : (
            timeLabel(last[0] + 300) + ' UTC'
          )}
        </small>
        <button
          disabled={busy}
          aria-busy={busy}
          title="Refresh market"
          aria-label="Refresh market"
          onClick={reload}
        >
          <RefreshCw />
        </button>
      </div>
      {!last ? (
        <div className="plot pendingPlot">
          <Loading emblem>Loading price history</Loading>
        </div>
      ) : bars.length ? (
        <Plot interval={interval} bars={bars} line={line} />
      ) : (
        <p className="empty">No complete {interval} candles yet. Try a shorter interval.</p>
      )}
    </section>
  );
}

function Equity({ result }) {
  const values = result.equity.map((row) => row.value);
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const d = values
    .map(
      (v, i) =>
        (i ? 'L' : 'M') +
        (i * 800) / (values.length - 1) +
        ' ' +
        (hi === lo ? 46 : 86 - ((v - lo) / (hi - lo)) * 80),
    )
    .join(' ');
  return (
    <div className="equity">
      <svg preserveAspectRatio="none" viewBox="0 0 800 96" role="img" aria-label="Simulated equity in USD">
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity=".34" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={d + 'L800 96H0Z'} fill="url(#area)" />
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth="1.7" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="row">
        <small>{stamp(result.equity[0].time)} UTC</small>
        <small>{stamp(result.equity.at(-1).time)} UTC</small>
      </div>
    </div>
  );
}

export function Results({ result, inspect, count, interval, label, connect, pending }) {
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
          <div className="equity pendingPlot" />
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
                ' candles. Choose a shorter interval or a market with at least 16 candles.'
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
          <Equity result={result} />
        </>
      ) : (
        <div className="fills">
          {result.fills.length ? (
            <table>
              <thead>
                <tr>
                  <th>Time (UTC)</th>
                  <th>Side</th>
                  <th>Price</th>
                  <th>Quantity</th>
                  <th>Fee</th>
                </tr>
              </thead>
              <tbody>
                {result.fills.toReversed().map((f) => (
                  <tr key={f.time}>
                    <td>{stamp(f.time)}</td>
                    <td className={f.side === 'buy' ? 'up' : 'down'}>{f.side}</td>
                    <td>{price(f.price)}</td>
                    <td>{price(f.quantity)}</td>
                    <td>{usd(f.fee)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No simulated fills for this run.</p>
          )}
        </div>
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
