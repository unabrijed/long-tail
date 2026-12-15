'use client';

import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { price, amount } from './pool-picker';
import { Loading } from './loaders';
import { calculateStudies } from './chart-studies';
import { StudyLegend } from './study-legend';
import { chartData } from './chart-data';

const usd = (v) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const stamp = (time) => new Date(time * 1000).toISOString().slice(0, 16).replace('T', ' ');
const value = (n) => (n == null ? '—' : n > 0 && n < 0.00001 ? n.toExponential(4) : price(n));

function FillCard({ fill, dismiss, right }) {
  return (
    <div className={'tradeCard' + (dismiss ? ' pinned' : '') + (right ? ' right' : '')}>
      <div className="row">
        <strong className={fill.side === 'buy' ? 'up' : 'down'}>Simulated {fill.side}</strong>
        {dismiss && (
          <button aria-label="Clear selected fill" onClick={dismiss}>
            <X />
          </button>
        )}
      </div>
      <small>{stamp(fill.time)} UTC</small>
      <div className="row">
        <span>Fill price</span>${price(fill.price)}
      </div>
      <div className="row">
        <span>Quantity</span>
        {price(fill.quantity)}
      </div>
      <div className="row">
        <span>Fee</span>
        {usd(fill.fee)}
      </div>
      {fill.pnl != null && (
        <div className="row">
          <span>Realized P&amp;L</span>
          {usd(fill.pnl)}
        </div>
      )}
    </div>
  );
}

const emptyStudies = [];

export function Plot({
  plotRef,
  bars,
  identity,
  result,
  visible,
  thresholds,
  interval,
  studies = emptyStudies,
  changeStudy,
}) {
  const host = useRef(null);
  const [engine, setEngine] = useState(null);
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState(null);
  const [right, setRight] = useState(false);
  const [selected, setSelected] = useState(null);
  const [tops, setTops] = useState([]);
  const { data, index } = useMemo(() => chartData(bars), [bars]);
  const calculated = useMemo(
    () => calculateStudies(studies, data.candles, interval),
    [studies, data, interval],
  );
  const extraPanes = calculated.filter((item) => item.pane);
  const fills = useMemo(() => new Map(result?.fills.map((fill) => [fill.time, fill])), [result]);

  useEffect(() => {
    let disposed = false,
      plot;
    import('./chart-engine')
      .then(({ createPlot }) => {
        if (disposed) return;
        plot = createPlot(host.current, {
          inspect(index, left) {
            setCursor(index);
            setRight(left);
          },
          select: setSelected,
          layout: setTops,
        });
        setEngine(plot);
      })
      .catch((error) => {
        if (disposed) return;
        console.error('Unable to initialize chart', error);
        setFailed(true);
      });
    return () => {
      disposed = true;
      plot?.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    engine?.update({
      bars,
      data,
      index,
      fills,
      result,
      visible,
      thresholds,
      studies: calculated,
      key: identity,
    });
  }, [engine, bars, data, index, fills, result, visible, thresholds, calculated, identity]);
  useImperativeHandle(plotRef, () => engine, [engine]);

  const at = cursor != null && bars[cursor] ? cursor : bars.length - 1;
  const current = bars[at];
  const change = (current[4] / current[1] - 1) * 100;
  const fill = visible.trades && (selected?.fill || (cursor != null && fills.get(current[0])));
  return (
    <div className="plot">
      <div className={'priceLegend ' + (change >= 0 ? 'positive' : 'negative')}>
        <span className="inspectTime">{stamp(current[0])} UTC</span>
        <div className="barValues">
          {['O', 'H', 'L', 'C'].map((label, i) => (
            <span key={label}>
              {label} <b>{value(current[i + 1])}</b>
            </span>
          ))}
        </div>
        <b>
          {change > 0 ? '+' : ''}
          {change.toFixed(2)}%
        </b>
        {visible.volume && (
          <span>
            Vol <strong>{amount(current[5])}</strong>
          </span>
        )}
        {visible.emaFast && <span className="emaFast">EMA 9 · {value(data.emaFast[at].value)}</span>}
        {visible.emaSlow && <span className="emaSlow">EMA 21 · {value(data.emaSlow[at].value)}</span>}
        {calculated.map(
          (item, i) => !item.pane && <StudyLegend key={i} item={item} change={changeStudy} at={at} />,
        )}
      </div>
      <div
        className="plotFrame"
        style={extraPanes.length ? { minHeight: 285 + 108 * extraPanes.length } : undefined}
      >
        <div
          className="plotHost"
          ref={host}
          role="group"
          tabIndex={0}
          aria-label={
            interval +
            ' price chart in USD. Arrows inspect bars, plus and minus zoom, Home fits all, End returns to the latest bar.'
          }
        />
        {!engine && (
          <div className="loadingCanvas pendingPlot">
            {failed ? (
              <p role="alert">Chart could not load. Refresh the page to retry.</p>
            ) : (
              <Loading>Loading chart</Loading>
            )}
          </div>
        )}
        {extraPanes.map(
          (item) =>
            tops[item.pane] > 0 && (
              <StudyLegend key={item.pane} item={item} change={changeStudy} at={at} top={tops[item.pane]} />
            ),
        )}
        {visible.rsi && tops[1] > 0 && (
          <div className="paneCaption rsi" style={{ top: tops[1] }}>
            <span>RSI 14</span> {data.rsi[at].value?.toFixed(2) ?? '—'}
            {thresholds.length <= 3 && <small>{thresholds.join(' / ')}</small>}
          </div>
        )}
        {visible.equity && result && tops[2] > 0 && (
          <div className="paneCaption equityValue" style={{ top: tops[2] }}>
            <span>Equity</span> {usd(result.equity[at].value)}
            <small>Start {usd(result.assumptions.capital)}</small>
          </div>
        )}
      </div>
      {fill && (
        <FillCard
          fill={fill}
          right={selected?.right ?? right}
          dismiss={selected ? () => engine.clear() : null}
        />
      )}
    </div>
  );
}
