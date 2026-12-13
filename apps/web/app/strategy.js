'use client';
import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { template, validate } from '@tailsmith/core';
import { ActionButton } from './loaders';
import { useSession } from './session';

export const fields = {
  price: 'Price ($)',
  rsi: 'RSI (14)',
  emaFast: 'EMA (9)',
  emaSlow: 'EMA (21)',
  openPositions: 'Open positions',
  closedTrades: 'Closed trades',
  unrealizedPnl: 'Open P&L (%)',
  barsSinceClose: 'Bars since exit',
};
export const operators = { lt: '<', lte: '≤', eq: '=', gte: '≥', gt: '>' };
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

function Save({ market, strategy, result, timeframe, viewLibrary }) {
  const { account, open, api } = useSession();
  const [state, set] = useState({});
  async function save(handle) {
    set({ busy: true });
    try {
      if (result && !market.inputSha256) throw Error('Refresh the market before saving this run.');
      await api(
        '/v1/library',
        'POST',
        {
          pool: market.address,
          history: market.history,
          strategy,
          timeframe,
          inputSha256: result ? market.inputSha256 : undefined,
        },
        { handle },
      );
      set({ saved: true });
    } catch (e) {
      set({ error: e.message });
    }
  }
  const label = result ? 'Save run' : 'Save rules';
  return (
    <>
      <ActionButton
        className="outline saveStrategy"
        disabled={!market || !strategy}
        title={
          state.saved
            ? 'View saved strategies in your portfolio'
            : result
              ? 'Save these rules and this backtest privately'
              : 'Save these rules privately'
        }
        pending={state.busy && 'Saving'}
        onClick={() =>
          state.saved
            ? viewLibrary()
            : account
              ? save(account.handle)
              : open(
                  'login',
                  'Sign in to save these rules' +
                    (result ? ' and this backtest' : '') +
                    ' to your private portfolio.',
                  save,
                )
        }
      >
        {state.saved ? (
          <>
            <Check /> Saved
          </>
        ) : (
          <>
            <Bookmark />
            {label}
          </>
        )}
      </ActionButton>
      {state.error && <div role="alert">{state.error}</div>}
      {state.saved && (
        <div className="saveNotice" role="status">
          {result ? 'Saved privately' : 'Saved to portfolio'}
          <button onClick={viewLibrary}>
            View portfolio <ArrowUpRight />
          </button>
        </div>
      )}
    </>
  );
}

export function Strategy({
  source,
  update,
  run,
  running,
  disabled,
  error,
  completed,
  interval,
  market,
  strategy: valid,
  result,
  viewLibrary,
}) {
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
              <input
                value={strategy.name}
                maxLength={80}
                onChange={(e) => change({ name: e.target.value })}
              />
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
        <div className="runActions">
          <ActionButton
            className="primary"
            disabled={disabled}
            pending={running && 'Running backtest'}
            onClick={run}
          >
            <Play fill="currentColor" /> Run backtest
          </ActionButton>
          <Save
            key={JSON.stringify([
              source,
              market?.address,
              market?.history,
              market?.inputSha256,
              interval,
              !!result,
            ])}
            market={disabled && (result || running) ? null : market}
            strategy={valid}
            result={result}
            timeframe={interval}
            viewLibrary={viewLibrary}
          />
        </div>
      </div>
    </section>
  );
}
