'use client';
import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { template, validate } from '@tailsmith/core';
import { ActionButton } from './loaders';

const fields = {
  price: 'Price ($)',
  rsi: 'RSI (14)',
  emaFast: 'EMA (9)',
  emaSlow: 'EMA (21)',
  openPositions: 'Open positions',
  closedTrades: 'Closed trades',
  unrealizedPnl: 'Open P&L (%)',
  barsSinceClose: 'Bars since exit',
};
const operators = { lt: '<', lte: '≤', eq: '=', gte: '≥', gt: '>' };
const format = (value) => JSON.stringify(value, null, 2);
const number = (e) => (e.target.value === '' ? null : e.target.valueAsNumber);

function Conditions({ side, group, change }) {
  const mode = group.all ? 'all' : 'any';
  const rules = group[mode] || [group];
  const entry = side === 'Entry';
  const save = (next) => change({ [mode]: next });
  const edit = (index, patch) => save(rules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)));
  return (
    <section className="conditions">
      <div className="row">
        <h3 className={entry ? 'up' : 'down'}>
          {entry ? <ArrowUpRight /> : <ArrowDownRight />}
          {side} conditions
        </h3>
        <select
          className="matchMode"
          value={mode}
          aria-label={side + ' match mode'}
          onChange={(e) => change({ [e.target.value]: rules })}
        >
          <option value="all">Match all</option>
          <option value="any">Match any</option>
        </select>
      </div>
      {rules.map((rule, i) => {
        const label = side + ' ' + (i + 1);
        return (
          <div key={i} className="rule">
            <select
              value={rule.field}
              aria-label={label + ' indicator'}
              onChange={(e) => edit(i, { field: e.target.value })}
            >
              {Object.entries(fields).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={rule.op}
              aria-label={label + ' comparison'}
              onChange={(e) => edit(i, { op: e.target.value })}
            >
              {Object.entries(operators).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="any"
              aria-label={label + ' value'}
              value={rule.value ?? ''}
              onChange={(e) => edit(i, { value: number(e) })}
            />
            <button
              aria-label={'Remove ' + label}
              disabled={rules.length === 1}
              onClick={() => save(rules.filter((_, j) => i !== j))}
            >
              <X />
            </button>
          </div>
        );
      })}
      <button
        className="addRule"
        disabled={rules.length >= 20}
        onClick={() => save([...rules, { field: 'price', op: entry ? 'lt' : 'gt', value: 0 }])}
      >
        <Plus /> Add {side.toLowerCase()} condition
      </button>
    </section>
  );
}

function flat(group) {
  return (group.all || group.any || [group]).every((rule) => rule.field);
}

export function Strategy({ source, update, run, running, disabled, error, completed, interval }) {
  const [code, setCode] = useState(() => {
    try {
      const parsed = validate(JSON.parse(source));
      return !flat(parsed.entry) || !flat(parsed.exit);
    } catch {
      return true;
    }
  });
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!completed) {
      setDone(false);
      return;
    }
    setDone(true);
    const id = setTimeout(() => setDone(false), 1800);
    return () => clearTimeout(id);
  }, [completed]);
  const strategy = code ? null : JSON.parse(source);
  function showBuilder() {
    try {
      const value = validate(JSON.parse(source));
      if (!flat(value.entry) || !flat(value.exit)) throw Error('Use JSON to edit nested condition groups.');
      setMessage('');
      setCode(false);
    } catch (e) {
      setMessage(e.message);
    }
  }
  function change(patch) {
    setMessage('');
    update(format({ ...strategy, ...patch }));
  }
  return (
    <section className="panel strategy">
      <div className="panelHead">
        <h2>
          <SlidersHorizontal /> Strategy
        </h2>
        <div className="switch">
          <button aria-pressed={!code} onClick={showBuilder}>
            Builder
          </button>
          <button aria-pressed={code} onClick={() => setCode(true)}>
            JSON
          </button>
        </div>
      </div>
      <div className="editor">
        {code ? (
          <textarea
            autoCapitalize="none"
            aria-label="Strategy JSON"
            spellCheck={false}
            value={source}
            onChange={(e) => {
              setMessage('');
              update(e.target.value);
            }}
          />
        ) : (
          <>
            <label>
              Strategy name
              <input value={strategy.name} onChange={(e) => change({ name: e.target.value })} />
            </label>
            <div className="sizing">
              {[
                ['orderUsd', 'Order size'],
                ['maxExposureUsd', 'Max exposure'],
              ].map(([key, label]) => (
                <label key={key}>
                  {label}
                  <span className="currency">
                    <input
                      aria-label={label}
                      type="number"
                      min="0"
                      step="any"
                      value={strategy[key] ?? ''}
                      onChange={(e) => change({ [key]: number(e) })}
                    />
                    <span>USD</span>
                  </span>
                </label>
              ))}
            </div>
            <Conditions side="Entry" group={strategy.entry} change={(entry) => change({ entry })} />
            <Conditions side="Exit" group={strategy.exit} change={(exit) => change({ exit })} />
          </>
        )}
        {(message || error) && <p role="alert">{message || error}</p>}
      </div>
      <div className="runArea">
        <div className="row">
          <span role="status" className={done && !running ? 'up' : ''}>
            {done && !running ? (
              <>
                <Check /> Backtest complete
              </>
            ) : (
              interval + ' candles · $10,000 paper balance'
            )}
          </span>
          <button
            title="Reset to RSI recovery"
            onClick={() => {
              setMessage('');
              update(format(template));
            }}
          >
            <RotateCcw />
            Reset
          </button>
        </div>
        <ActionButton
          className="primary"
          disabled={disabled}
          pending={running && 'Running backtest'}
          onClick={run}
        >
          <Play fill="currentColor" /> Run backtest
        </ActionButton>
      </div>
    </section>
  );
}
