'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { earliestDate, historyWindow } from '@tailsmith/core';
import { minimumBars } from './chart-data';
import { historyLabel } from './history';

const groups = [
  ['volume', 'Volume'],
  ['emaFast', 'EMA 9'],
  ['emaSlow', 'EMA 21'],
  ['rsi', 'RSI 14'],
  ['trades', 'Simulated fills'],
  ['equity', 'Equity'],
];

export function IndicatorMenu({ visible, toggle, restore, result, barCount }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!box.current.contains(event.target)) setOpen(false);
    }
    function close(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        box.current.firstElementChild.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="indicatorMenu" ref={box}>
      <button
        aria-expanded={open}
        title="Indicators and overlays"
        aria-label="Indicators"
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal />
        <span>Indicators</span>
        <ChevronDown />
      </button>
      {open && (
        <div className="indicatorOptions" role="group" aria-label="Indicators and overlays">
          {groups.map(([key, label]) => {
            const needsBars = barCount < (minimumBars[key] ?? 0);
            const disabled = needsBars || (!result && (key === 'trades' || key === 'equity'));
            return (
              <button
                key={key}
                aria-pressed={!disabled && visible[key]}
                onClick={() => toggle(key)}
                disabled={disabled}
              >
                <i className={key} />
                {label}
                {needsBars && <small>Needs {minimumBars[key]} bars</small>}
                {!disabled && visible[key] && <Check />}
              </button>
            );
          })}
          <button onClick={restore}>Use strategy defaults</button>
        </div>
      )}
    </div>
  );
}

const iso = (date) => new Date(date).toISOString().slice(0, 10);
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const presets = ['recent', '7d', '14d', '30d'];

function CustomRange({ history, select, close }) {
  const ref = useRef(null);
  const fixed = history.includes('..');
  const now = Date.now();
  const today = iso(now);
  const [mode, setMode] = useState(fixed ? 'Dates' : 'Rolling days');
  const [days, setDays] = useState(history.endsWith('d') ? history.slice(0, -1) : '7');
  const [from, setFrom] = useState(fixed ? history.split('..')[0] : iso(now - 6 * 86400000));
  const [to, setTo] = useState(fixed ? history.split('..')[1] : today);
  const [error, setError] = useState('');
  useEffect(() => {
    ref.current.showModal();
  }, []);
  function apply(event) {
    event.preventDefault();
    const next = mode === 'Dates' ? from + '..' + to : days + 'd';
    try {
      historyWindow(next);
      select(next);
      ref.current.close();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <dialog
      className="rangeDialog"
      ref={ref}
      aria-label="Custom backtest period"
      onClose={close}
      onClick={(event) => {
        if (event.target === ref.current) ref.current.close();
      }}
    >
      <form onSubmit={apply} onChange={() => setError('')}>
        <div className="row">
          <h2>Backtest period</h2>
          <button type="button" aria-label="Close period picker" onClick={() => ref.current.close()}>
            <X />
          </button>
        </div>
        <div className="switch">
          {['Rolling days', 'Dates'].map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={mode === option}
              onClick={() => {
                setMode(option);
                setError('');
              }}
            >
              {option}
            </button>
          ))}
        </div>
        {mode === 'Dates' ? (
          <>
            <div className="dateFields">
              <label>
                From
                <input
                  type="date"
                  min={earliestDate}
                  max={today}
                  required
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </label>
              <label>
                Through
                <input
                  type="date"
                  min={from}
                  max={today}
                  required
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                />
              </label>
            </div>
            <p>Up to 30 days, including both dates. All times are UTC.</p>
          </>
        ) : (
          <>
            <label>
              Days
              <input
                type="number"
                min="1"
                max="30"
                step="1"
                required
                value={days}
                onChange={(event) => setDays(event.target.value)}
              />
            </label>
            <p>Choose 1–30 days ending at the latest completed candle.</p>
          </>
        )}
        {error && <div role="alert">{error}</div>}
        <button className="primary" type="submit">
          Apply period
        </button>
      </form>
    </dialog>
  );
}

export function HistoryControls({ bars, history, partial, select, busy }) {
  const [picker, setPicker] = useState(false);
  const first = bars[0]?.[0],
    last = bars.at(-1)?.[0];
  const dates = bars.length ? [shortDate.format(first * 1000), shortDate.format(last * 1000)] : [];
  const custom = !presets.includes(history);
  const label = custom && !history.includes('..') ? historyLabel(history) : 'Custom';
  return (
    <div className={'chartRange' + (partial || custom ? ' showCoverage' : '')}>
      <div className="periods" role="group" aria-label="Backtest period">
        <span>Backtest</span>
        {presets.map((value) => (
          <button
            key={value}
            disabled={busy}
            aria-pressed={history === value}
            title={
              value === 'recent'
                ? 'Most recent 1,000 five-minute candles'
                : 'Backtest the last ' + value.slice(0, -1) + ' days'
            }
            onClick={() => select(value)}
          >
            {historyLabel(value)}
          </button>
        ))}
        <button
          aria-label="Custom backtest period"
          title="Custom backtest period"
          disabled={busy}
          aria-pressed={custom}
          onClick={() => setPicker(true)}
        >
          <CalendarDays />
          <span>{label}</span>
        </button>
      </div>
      {!!bars.length && (
        <small title={new Date(first * 1000).toISOString() + ' – ' + new Date(last * 1000).toISOString()}>
          {partial && <strong>Partial history · </strong>}
          <span>{[...new Set(dates)].join(' – ')} · </span>
          {bars.length.toLocaleString('en-US')} {bars.length === 1 ? 'bar' : 'bars'}
        </small>
      )}
      {picker && <CustomRange history={history} select={select} close={() => setPicker(false)} />}
    </div>
  );
}
