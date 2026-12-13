'use client';
import { useEffect, useState } from 'react';
import { Modal, useSession } from './session';
import { Bot, RefreshCw, Plus, History, ChevronDown, SlidersHorizontal, Activity } from 'lucide-react';
import { ActionButton, Skeleton } from './loaders';
import { validate } from '@tailsmith/core';
import { TokenIcon, price } from './pool-picker';
import { Attribution } from './attribution';

export function useApi() {
  const { account, api: request } = useSession();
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
    return request(path, method, body, { token: account ? undefined : token.trim() });
  }
  return {
    account,
    authorized: !!account || !!token.trim(),
    token,
    setToken,
    error,
    setError,
    api,
    busy,
    act,
  };
}
export function KeyInput({ token, setToken, busy }) {
  const { account, open } = useSession();
  if (account) return null;
  return (
    <>
      <div className="workspaceLogin">
        <button className="outline" onClick={() => open('login')}>
          Sign in
        </button>
        <span>Use your personal workspace or enter a token below.</span>
      </div>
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
    </>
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

function Decision({ payload, created_at }) {
  const { fill, action, reason } = payload;
  const observed = new Date(created_at).toISOString().slice(0, 19).replace('T', ' ');
  return (
    <details className="botDecision">
      <summary>
        <span>{observed} UTC</span>
        {fill && (
          <strong className={fill.side === 'buy' ? 'up' : 'down'}>
            Filled {fill.side} · {price(fill.quantity)} at ${price(fill.price)}
          </strong>
        )}
        <span>
          New signal · {action} · {reason}
        </span>
      </summary>
      <pre>{JSON.stringify(payload, null, 2)}</pre>
    </details>
  );
}

export function BotConsole({ source, market, choose, edit }) {
  const strategy = readStrategy(source);
  const pool = market?.address;
  const { account, authorized, token, setToken, error, setError, api, busy, act } = useApi(),
    [bots, setBots] = useState(null),
    [online, setOnline] = useState(null),
    [decisions, setDecisions] = useState([]),
    [selected, setSelected] = useState(null),
    [remove, setRemove] = useState(null);
  async function refresh() {
    const [rows, health] = await Promise.all([api('/v1/bots'), api('/health').catch(() => null)]);
    setBots(rows);
    setOnline(health?.capabilities?.paperBots ?? false);
  }
  useEffect(() => {
    if (account) act('refresh', refresh);
  }, [account?.handle]);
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
        {online === false && (
          <p className="workerStatus" role="status">
            Worker offline. You can save bots, but they won’t process candles until it reconnects.
          </p>
        )}
        <KeyInput
          token={token}
          busy={busy}
          setToken={(value) => {
            setToken(value);
            setBots(null);
            setSelected(null);
            setDecisions([]);
            setError('');
          }}
        />
        <div className="panelFoot">
          <ActionButton
            pending={busy === 'refresh' && 'Refreshing'}
            disabled={!!busy || !authorized}
            onClick={() => act('refresh', refresh)}
          >
            <RefreshCw /> Refresh bots
          </ActionButton>
          <ActionButton
            className="primary"
            pending={busy === 'create' && 'Creating bot'}
            disabled={!!busy || !authorized || !pool || !strategy}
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
              : account
                ? 'Refresh to see bot activity.'
                : 'Sign in or enter a workspace token and refresh.'}
          </div>
        ) : (
          bots.map((bot) => (
            <div className="botRow" key={bot.id}>
              <div>
                <h2>
                  {bot.name} <span className="pill">{bot.status}</span>
                </h2>
                <a
                  className="botPool"
                  href={'https://www.geckoterminal.com/solana/pools/' + bot.pool}
                  target="_blank"
                  rel="noreferrer"
                  title={bot.pool}
                >
                  Pool {bot.pool.slice(0, 5)}…{bot.pool.slice(-5)}
                </a>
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
                {(bot.status === 'running'
                  ? ['pause', 'stop']
                  : bot.status === 'paused'
                    ? ['resume', 'stop']
                    : ['start']
                ).map((action) => (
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
                      setSelected(bot);
                      setDecisions(history);
                    })
                  }
                >
                  <History /> Inspect decisions
                </ActionButton>
                {account && bot.status === 'stopped' && (
                  <button
                    disabled={!!busy}
                    onClick={() => {
                      setError('');
                      setRemove(bot);
                    }}
                  >
                    Delete bot
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </section>
      {remove && (
        <Modal title="Delete paper bot" close={() => setRemove(null)} busy={!!busy}>
          <p>
            Delete {remove.name}, its simulated positions and all its decisions? This permanently removes its
            balance from your portfolio.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <ActionButton
              className="danger"
              pending={busy === 'delete' && 'Deleting'}
              onClick={() =>
                act('delete', async () => {
                  await api('/v1/bots/' + remove.id, 'DELETE');
                  if (selected?.id === remove.id) {
                    setSelected(null);
                    setDecisions([]);
                  }
                  setRemove(null);
                  await refresh();
                })
              }
            >
              Delete permanently
            </ActionButton>
            <button onClick={() => setRemove(null)} disabled={!!busy}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {selected && (
        <section className="panel history">
          <h2>{selected.name} · Decision history</h2>
          <Attribution />
          {!decisions.length && (
            <p>No decisions yet. Start the worker and wait for a fresh completed candle.</p>
          )}
          {decisions.map((d) => (
            <Decision key={d.id} {...d} />
          ))}
        </section>
      )}
    </div>
  );
}
