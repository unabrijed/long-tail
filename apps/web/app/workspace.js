'use client';
import { requireApi } from './api-url';
import { useState } from 'react';
import { Bot, RefreshCw, Plus, History, ChevronDown, SlidersHorizontal, Activity } from 'lucide-react';
import { ActionButton, Skeleton } from './loaders';
import { validate } from '@tailsmith/core';
import { TokenIcon } from './pool-picker';
import { Attribution } from './attribution';

export function useApi() {
  const [token, setToken] = useState(''),
    [busy, setBusy] = useState(''),
    [error, setError] = useState('');
  async function act(action, fn) {
    setBusy(action);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }
  async function api(path, method = 'GET', body) {
    const r = await fetch(requireApi() + path, {
      method,
      headers: {
        authorization: 'Bearer ' + token.trim(),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.error || 'Request failed');
    return d;
  }
  return { token, setToken, error, setError, api, busy, act };
}
export function KeyInput({ token, setToken, busy }) {
  return (
    <label>
      Workspace API token
      <input
        type="password"
        autoComplete="off"
        readOnly={!!busy}
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="Token stays in memory for this screen only"
      />
    </label>
  );
}

export function readStrategy(source) {
  try {
    return validate(JSON.parse(source));
  } catch {
    return null;
  }
}

export function StudioChoices({
  market,
  strategy,
  choose,
  edit,
  busy,
  bindMarket = true,
  bindStrategy = true,
}) {
  return (
    <>
      {bindMarket && (
        <button className="agentChoice" disabled={!!busy} onClick={choose}>
          <TokenIcon name={market?.name || 'SOL'} />
          {market ? market.name + ' · ' + market.dex : 'Select market'}
          <ChevronDown />
        </button>
      )}
      {bindStrategy && (
        <button className="agentChoice" disabled={!!busy} onClick={edit}>
          <SlidersHorizontal />
          {strategy?.name || 'Fix the strategy in Studio'}
          <span>Edit in Studio</span>
        </button>
      )}
    </>
  );
}

export function BotConsole({ source, market, choose, edit }) {
  const strategy = readStrategy(source);
  const pool = market?.address;
  const { token, setToken, error, setError, api, busy, act } = useApi(),
    [bots, setBots] = useState(null),
    [decisions, setDecisions] = useState([]),
    [selected, setSelected] = useState('');
  async function refresh() {
    setBots(await api('/v1/bots'));
  }
  return (
    <div className="workspace bots">
      <section className="panel">
        <div className="panelHead">
          <h2>
            <Bot />
            Paper bots
          </h2>
          <span>5m · USD simulation</span>
        </div>
        <StudioChoices market={market} strategy={strategy} choose={choose} edit={edit} busy={busy} />
        <p>
          New bots start stopped with your Studio strategy. Pausing or stopping keeps positions open and
          cancels pending orders. Fills use the next observed candle, with a 0.30% fee and 0.50% slippage.
        </p>
        <KeyInput
          token={token}
          busy={busy}
          setToken={(value) => {
            setToken(value);
            setBots(null);
            setSelected('');
            setDecisions([]);
            setError('');
          }}
        />
        <div className="panelFoot">
          <ActionButton
            pending={busy === 'refresh' && 'Refreshing'}
            disabled={!!busy || !token.trim()}
            onClick={() => act('refresh', refresh)}
          >
            <RefreshCw /> Refresh bots
          </ActionButton>
          <ActionButton
            className="primary"
            pending={busy === 'create' && 'Creating bot'}
            disabled={!!busy || !token.trim() || !pool || !strategy}
            onClick={() =>
              act('create', async () => {
                await api('/v1/bots', 'POST', { pool, strategy });
                await refresh();
              })
            }
          >
            <Plus /> Create paper bot
          </ActionButton>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
      <section className="panel botList">
        <div className="panelHead">
          <h2>
            <Activity /> Bot activity
          </h2>
          {bots && (
            <span>
              {bots.length} {bots.length === 1 ? 'bot' : 'bots'}
            </span>
          )}
        </div>
        {!!bots?.length && <Attribution />}
        {!bots?.length && busy ? (
          <div aria-hidden="true">
            {[55, 42, 48].map((width) => (
              <div className="pendingBot" key={width}>
                <Skeleton width={width + '%'} height={14} />
                <Skeleton width="85%" />
                <Skeleton width="66%" />
              </div>
            ))}
          </div>
        ) : !bots?.length ? (
          <div className="empty">
            <Bot />
            <strong>{bots ? 'No paper bots yet' : 'View your paper bots'}</strong>
            {bots
              ? 'Choose a market and create your first bot.'
              : 'Enter your workspace token and refresh to see bot activity.'}
          </div>
        ) : (
          bots.map((bot) => (
            <div className="botRow" key={bot.id}>
              <div>
                <h2>
                  {bot.name} <span className="pill">{bot.status}</span>
                </h2>
                <p>
                  Cash ${bot.state.cash.toFixed(2)} · Position {bot.state.quantity.toPrecision(5)} · Realized
                  ${bot.state.realizedPnl.toFixed(2)}
                </p>
                <small>
                  Last heartbeat: {bot.heartbeat ? new Date(bot.heartbeat).toLocaleString() : 'Not started'}
                </small>
                {bot.error && (
                  <p role="status" className="error">
                    {bot.error}
                  </p>
                )}
              </div>
              <div>
                {['start', 'pause', 'resume', 'stop'].map((action) => (
                  <button
                    key={action}
                    disabled={!!busy}
                    aria-busy={busy === action + bot.id}
                    onClick={() =>
                      act(action + bot.id, async () => {
                        await api('/v1/bots/' + bot.id + '/' + action, 'POST', {});
                        await refresh();
                      })
                    }
                  >
                    {busy === action + bot.id ? (
                      <span role="status" className="shimmer">
                        {action}
                      </span>
                    ) : (
                      action
                    )}
                  </button>
                ))}
                <ActionButton
                  disabled={!!busy}
                  pending={busy === 'inspect' + bot.id && 'Loading'}
                  onClick={() =>
                    act('inspect' + bot.id, async () => {
                      const history = await api('/v1/bots/' + bot.id + '/decisions');
                      setSelected(bot.name);
                      setDecisions(history);
                    })
                  }
                >
                  <History /> Inspect decisions
                </ActionButton>
              </div>
            </div>
          ))
        )}
      </section>
      {selected && (
        <section className="panel history">
          <h2>{selected} · Decision history</h2>
          <Attribution />
          {!decisions.length && (
            <p>No decisions yet. Start the worker and wait for a fresh completed candle.</p>
          )}
          {decisions.map((d) => (
            <details key={d.id}>
              <summary>
                {new Date(d.created_at).toLocaleString()} · {d.payload.action} · {d.payload.reason}
              </summary>
              <pre>{JSON.stringify(d.payload, null, 2)}</pre>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
