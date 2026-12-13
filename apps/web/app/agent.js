'use client';

import { useEffect, useState } from 'react';
import { useSession } from './session';
import { ArrowLeft, Check, Copy, Plug, ShieldCheck, KeyRound, RefreshCw } from 'lucide-react';
import { apiBase } from './api-url';
import { testConnection } from './mcp';
import { Demo } from './agent-demo';
import './agent.css';
import { KeyInput, useApi, StudioChoices, readStrategy } from './workspace';
import { ActionButton } from './loaders';
import { historyLabel } from './history';

function CopyValue({ value, label }) {
  const [status, setStatus] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('Copied');
    } catch {
      setStatus('Select and copy manually');
    }
  }
  return (
    <button key={value} onClick={copy}>
      {status === 'Copied' ? <Check /> : <Copy />}
      {status || label}
    </button>
  );
}

function Configuration({ demo = false }) {
  const [client, select] = useState('Codex');
  const url = new URL(apiBase + (demo ? '/mcp/demo' : '/mcp'), window.location.origin).href;
  const name = demo ? 'bonsai_demo' : 'bonsai';
  const config =
    client === 'Codex'
      ? '[mcp_servers.' +
        name +
        ']\nurl = "' +
        url +
        '"' +
        (demo ? '' : '\nbearer_token_env_var = "BONSAI_AGENT_TOKEN"')
      : JSON.stringify(
          {
            mcpServers: {
              [name]: {
                type: 'http',
                url,
                ...(demo ? {} : { headers: { Authorization: 'Bearer ${BONSAI_AGENT_TOKEN}' } }),
              },
            },
          },
          null,
          2,
        );
  return (
    <section className="panel">
      <div className="panelHead">
        <h2>
          <Plug /> {demo ? 'Use your agent' : 'MCP connection'}
        </h2>
        <div className="switch">
          {['Codex', 'Claude Code'].map((c) => (
            <button key={c} aria-pressed={client === c} onClick={() => select(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <ol className="setup">
        {!demo && (
          <li>
            <h3>Set the environment variable</h3>
            <p>
              Set <code>BONSAI_AGENT_TOKEN</code> to your issued agent token in {client}’s environment.
            </p>
          </li>
        )}
        <li>
          <h3>Configure {client}</h3>
          <p>
            Add this to <code>{client === 'Codex' ? '~/.codex/config.toml' : '.mcp.json'}</code> and restart
            the client.
          </p>
          <pre>{config}</pre>
          <div className="row">
            <CopyValue key={client} value={config} label="Copy configuration" />
            <CopyValue value={url} label="Copy URL" />
          </div>
        </li>
        {demo ? (
          <li>
            <h3>Ask {client}</h3>
            <p className="agentPrompt">{demoPrompt}</p>
            <div className="row">
              <CopyValue value={demoPrompt} label="Copy prompt" />
            </div>
          </li>
        ) : (
          <li>
            <h3>Check agent access</h3>
            <p>
              Ask your agent to call <code>get_context</code>. Use <code>search_markets</code> for tickers and{' '}
              <code>backtest_strategy</code> for simulations. If you selected both a market and a strategy,
              the backtest needs no arguments.
            </p>
          </li>
        )}
      </ol>
    </section>
  );
}

function describe(target) {
  if (!target) return 'All workspace markets and strategies';
  return [
    target.market || 'Any market',
    target.strategy?.name || 'Any strategy',
    target.timeframe,
    target.history && historyLabel(target.history),
  ]
    .filter(Boolean)
    .join(' · ');
}

const demoPrompt =
  'Use bonsai_demo to check the scope, then backtest 5m and 15m. Verify the candle hashes match. Which interval had less drawdown, and what did it cost in net P&L? Explain the last simulated fill, include fees and cite the pool and UTC dates.';

export function AgentConsole({ workspace: privateView, switchMode, ...props }) {
  const { account } = useSession();
  return (
    <>
      <div className="agentNav">
        <div className="switch" role="group" aria-label="Agent mode">
          <button aria-pressed={!privateView} onClick={() => switchMode(false)}>
            Public demo
          </button>
          <button aria-pressed={privateView} onClick={() => switchMode(true)}>
            My workspace
          </button>
        </div>
        <span>
          <ShieldCheck />{' '}
          {privateView
            ? account
              ? '@' + account.handle
              : 'Private workspace'
            : 'Read-only · No token required'}
        </span>
      </div>
      {privateView ? (
        <Workspace {...props} />
      ) : (
        <Demo>
          <Configuration demo />
        </Demo>
      )}
    </>
  );
}

function Workspace({ market, source, interval, history, choose, edit }) {
  const { account, authorized, token, setToken, error, setError, api, act, busy } = useApi();
  const [tokens, setTokens] = useState(null);
  const [issued, setIssued] = useState(null);
  const [verified, setVerified] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [name, setName] = useState('My agent');
  const [binding, setBinding] = useState('both');
  const [manage, setManage] = useState(false);
  const bindMarket = binding !== 'strategy';
  const bindStrategy = binding !== 'market';
  const strategy = readStrategy(source);
  const ready = (!bindMarket || market) && (!bindStrategy || strategy);
  const target = {
    ...(bindMarket && market ? { pool: market.address, market: market.name + ' · ' + market.dex } : {}),
    ...(bindStrategy ? { strategy } : {}),
    timeframe: interval,
    history,
  };
  async function refresh() {
    setTokens(await api('/v1/tokens'));
  }
  useEffect(() => {
    if (account) act('refresh', refresh);
  }, [account?.handle]);
  async function issue() {
    const scopes = manage ? ['read', 'strategy:write', 'bots:control'] : ['read'];
    const data = await api('/v1/tokens', 'POST', { name: name.trim(), scopes, target });
    setIssued(data);
    setVerified('');
    await refresh();
  }
  function dismiss() {
    setIssued(null);
    setVerified('');
  }
  return (
    <div className="workspace agent">
      <section className="panel">
        <div className="panelHead">
          <h2>
            <ShieldCheck />
            Agent access
          </h2>
          <button onClick={edit}>
            <ArrowLeft />
            Studio
          </button>
        </div>
        {issued ? (
          <div className="issued">
            <h3>Save your agent token</h3>
            <p>{describe(issued.target)}</p>
            <p>Save it before leaving. You can revoke it later, but it cannot be shown again.</p>
            <code className="tokenValue">{issued.token}</code>
            <div className="panelFoot">
              <CopyValue value={issued.token} label="Copy token" />
              <ActionButton
                className="primary"
                disabled={!!busy}
                pending={busy === 'test' && (initialized ? 'Checking access' : 'Connecting')}
                onClick={() =>
                  act('test', async () => {
                    setInitialized(false);
                    setVerified('');
                    const context = await testConnection(issued.token, () => setInitialized(true));
                    setVerified('MCP connected · ' + describe(context.target));
                  })
                }
              >
                <Plug /> Test connection
              </ActionButton>
            </div>
            {verified && (
              <p className="up verified" role="status">
                <Check /> {verified}
              </p>
            )}
            <button onClick={dismiss} disabled={!!busy}>
              Done
            </button>
          </div>
        ) : (
          <>
            <p>Choose what this agent can backtest and which paper bots it can see.</p>
            <label>
              Limit access to
              <select disabled={!!busy} value={binding} onChange={(e) => setBinding(e.target.value)}>
                <option value="both">This market and strategy</option>
                <option value="market">This market, any strategy</option>
                <option value="strategy">This strategy, any market</option>
              </select>
            </label>
            <StudioChoices
              market={market}
              strategy={strategy}
              choose={choose}
              edit={edit}
              busy={busy}
              bindMarket={bindMarket}
              bindStrategy={bindStrategy}
            />
            <p>
              Backtests default to {interval} candles · {historyLabel(history)}.{' '}
              {bindStrategy && 'Issue a new token to include later strategy edits.'}
            </p>
            <label>
              Agent name
              <input
                value={name}
                readOnly={!!busy}
                maxLength={64}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={manage}
                disabled={!!busy}
                onChange={(e) => setManage(e.target.checked)}
              />
              Allow creating and controlling 5m paper bots
            </label>
          </>
        )}
        <KeyInput
          token={token}
          busy={busy}
          setToken={(value) => {
            setToken(value);
            setTokens(null);
            setError('');
          }}
        />
        <p>Only share the issued agent token with your client.</p>
        <div className="panelFoot">
          <ActionButton
            disabled={!!busy || !authorized}
            pending={(busy === 'refresh' || (busy === 'issue' && issued)) && 'Refreshing'}
            onClick={() => act('refresh', refresh)}
          >
            <RefreshCw /> Refresh credentials
          </ActionButton>
          {!issued && (
            <ActionButton
              className="primary"
              pending={busy === 'issue' && 'Issuing token'}
              disabled={!!busy || !authorized || !name.trim() || !ready}
              onClick={() => act('issue', issue)}
            >
              <KeyRound /> Issue agent token
            </ActionButton>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      <Configuration />
      {tokens && (
        <section className="panel credentials">
          <h2>Credentials</h2>
          {!tokens.length && <p>No credentials issued.</p>}
          {tokens.map((t) => (
            <div className="row" key={t.id}>
              <div>
                <strong>{t.name}</strong>
                <p>
                  {describe(t.target)} ·{' '}
                  {t.scopes.includes('bots:control') ? 'Bot control' : 'Read and backtest'}
                </p>
              </div>
              <ActionButton
                disabled={!!busy || !!t.revoked_at}
                pending={busy === 'revoke' + t.id && 'Revoking'}
                onClick={() =>
                  act('revoke' + t.id, async () => {
                    await api('/v1/tokens/' + t.id, 'DELETE');
                    if (t.id === issued?.id) dismiss();
                    await refresh();
                  })
                }
              >
                {t.revoked_at ? 'Revoked' : 'Revoke'}
              </ActionButton>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
