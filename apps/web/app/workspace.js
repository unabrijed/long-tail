'use client';
import { requireApi } from './api-url';
import { useState } from 'react';

export function useApi() {
  const [token, setToken] = useState(''),
    [error, setError] = useState('');
  async function api(path, method = 'GET', body) {
    setError('');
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
  return { token, setToken, error, setError, api };
}
export function KeyInput({ token, setToken }) {
  return (
    <label>
      Workspace API token
      <input
        type="password"
        autoComplete="off"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="Token stays in memory for this screen only"
      />
    </label>
  );
}
export function BotConsole({ strategyText, pool }) {
  const { token, setToken, error, setError, api } = useApi(),
    [bots, setBots] = useState([]),
    [decisions, setDecisions] = useState([]),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState('');
  async function act(fn) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    setBots(await api('/v1/bots'));
  }
  return (
    <>
      <section className="panel">
        <div className="panelHead">
          <h2>Paper bot control</h2>
          <span>Server-persisted · USD simulation</span>
        </div>
        <p>
          Choose a market and edit your strategy in Studio. New bots start stopped and always use 5m candles.
          Pause and stop preserve positions and cancel pending intents. Fills use 30 bps fees and 50 bps
          slippage at the next observed candle.
        </p>
        <KeyInput token={token} setToken={setToken} />
        <div className="panelFoot">
          <button disabled={busy || !token} onClick={() => act(refresh)}>
            Refresh bots
          </button>
          <button
            className="primary"
            disabled={busy || !token || !pool}
            onClick={() =>
              act(async () => {
                await api('/v1/bots', 'POST', { pool, strategy: JSON.parse(strategyText) });
                await refresh();
              })
            }
          >
            Create paper bot
          </button>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
      <section className="panel" style={{ marginTop: 20 }}>
        {bots.length === 0 ? (
          <div className="empty">No bots loaded. Authenticate and refresh, or create your first bot.</div>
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
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        await api('/v1/bots/' + bot.id + '/' + action, 'POST', {});
                        await refresh();
                      })
                    }
                  >
                    {action}
                  </button>
                ))}
                <button
                  onClick={() =>
                    act(async () => {
                      setSelected(bot.name);
                      setDecisions(await api('/v1/bots/' + bot.id + '/decisions'));
                    })
                  }
                >
                  Inspect decisions
                </button>
              </div>
            </div>
          ))
        )}
      </section>
      {selected && (
        <section className="panel" style={{ marginTop: 20 }}>
          <h2>{selected} · Decision history</h2>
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
    </>
  );
}
