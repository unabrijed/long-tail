'use client';

import { useState } from 'react';
import { ArrowLeft, ChevronDown, Check, Copy, Plug, ShieldCheck } from 'lucide-react';
import { validate } from '@tailsmith/core';
import { apiBase, requireApi } from './api-url';
import { KeyInput, useApi } from './workspace';
import { TokenIcon } from './pool-picker';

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

function Configuration() {
  const [client, select] = useState('Codex');
  const url = apiBase + '/mcp';
  const config =
    client === 'Codex'
      ? '[mcp_servers.bonsai]\nurl = "' + url + '"\nbearer_token_env_var = "BONSAI_AGENT_TOKEN"'
      : JSON.stringify(
          {
            mcpServers: {
              bonsai: { type: 'http', url, headers: { Authorization: 'Bearer ${BONSAI_AGENT_TOKEN}' } },
            },
          },
          null,
          2,
        );
  return (
    <section className="panel">
      <div className="panelHead">
        <h2>
          <Plug /> MCP connection
        </h2>
        <div className="switch">
          {['Codex', 'Claude Code'].map((c) => (
            <button key={c} aria-pressed={client === c} onClick={() => select(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <p>
        Set <code>BONSAI_AGENT_TOKEN</code> in your client’s environment using the issued agent token. Add
        this to <code>{client === 'Codex' ? '~/.codex/config.toml' : '.mcp.json'}</code> and restart the
        client.
      </p>
      <pre>{config}</pre>
      <div className="row">
        <CopyValue key={client} value={config} label="Copy configuration" />
        <CopyValue value={url} label="Copy URL" />
      </div>
      <p>
        Ask your agent to call <code>get_context</code> to confirm access. Use <code>search_markets</code> for
        tickers and <code>backtest_strategy</code> for simulations. With both selections bound, the backtest
        needs no arguments.
      </p>
    </section>
  );
}

function describe(target) {
  if (!target) return 'All workspace markets and strategies';
  return [target.market || 'Any market', target.strategy?.name || 'Any strategy', target.timeframe]
    .filter(Boolean)
    .join(' · ');
}

async function testConnection(token) {
  async function rpc(id, method, params) {
    const response = await fetch(requireApi() + '/mcp', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json();
    if (!response.ok || data.error || data.result?.isError)
      throw Error(data.error?.message || data.error || 'Unable to confirm MCP access');
    return data.result;
  }
  await rpc(1, 'initialize', {
    protocolVersion: '2025-06-18',
    clientInfo: { name: 'Bonsai Studio', version: '1' },
    capabilities: {},
  });
  const result = await rpc(2, 'tools/call', { name: 'get_context', arguments: {} });
  return JSON.parse(result.content[0].text);
}

export function AgentConsole({ market, source, interval, choose, edit }) {
  const { token, setToken, error, setError, api } = useApi();
  const [tokens, setTokens] = useState(null);
  const [issued, setIssued] = useState(null);
  const [verified, setVerified] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('My agent');
  const [binding, setBinding] = useState('both');
  const [manage, setManage] = useState(false);
  const bindMarket = binding !== 'strategy';
  const bindStrategy = binding !== 'market';
  let strategy;
  try {
    strategy = validate(JSON.parse(source));
  } catch {}
  const ready = (!bindMarket || market) && (!bindStrategy || strategy);
  const target = {
    ...(bindMarket && market ? { pool: market.address, market: market.name + ' · ' + market.dex } : {}),
    ...(bindStrategy ? { strategy } : {}),
    timeframe: interval,
  };
  async function act(fn) {
    setError('');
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
    setTokens(await api('/v1/tokens'));
  }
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
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    setVerified('');
                    const context = await testConnection(issued.token);
                    setVerified('MCP connected · ' + describe(context.target));
                  })
                }
              >
                Test connection
              </button>
            </div>
            {verified && (
              <p className="up" role="status">
                {verified}
              </p>
            )}
            <button onClick={dismiss} disabled={busy}>
              Done
            </button>
          </div>
        ) : (
          <>
            <p>
              Choose what this agent can backtest and which paper bots it can see. Each credential keeps a
              snapshot of your selections.
            </p>
            <label>
              Limit access to
              <select value={binding} onChange={(e) => setBinding(e.target.value)}>
                <option value="both">This market and strategy</option>
                <option value="market">This market, any strategy</option>
                <option value="strategy">This strategy, any market</option>
              </select>
            </label>
            {bindMarket && (
              <button className="agentChoice" onClick={choose}>
                <TokenIcon name={market?.name || 'SOL'} />
                {market ? market.name + ' · ' + market.dex : 'Select market'}
                <ChevronDown />
              </button>
            )}
            {bindStrategy && (
              <button className="agentChoice" onClick={edit}>
                {strategy?.name || 'Fix the strategy in Studio'}
                <span>Edit in Studio</span>
              </button>
            )}
            <p>
              {interval} backtests by default. New strategy edits require a new credential when the strategy
              is bound.
            </p>
            <label>
              Agent name
              <input value={name} maxLength={64} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="check">
              <input type="checkbox" checked={manage} onChange={(e) => setManage(e.target.checked)} />
              Allow creating and controlling 5m paper bots
            </label>
          </>
        )}
        <KeyInput
          token={token}
          setToken={(value) => {
            setToken(value);
            setTokens(null);
            setError('');
          }}
        />
        <p>Use your operator API token here. Only share the issued agent token with your client.</p>
        <div className="panelFoot">
          <button disabled={busy || !token.trim()} onClick={() => act(refresh)}>
            Refresh credentials
          </button>
          {!issued && (
            <button
              className="primary"
              disabled={busy || !token.trim() || !name.trim() || !ready}
              onClick={() => act(issue)}
            >
              Issue agent token
            </button>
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
              <button
                disabled={busy || !!t.revoked_at}
                onClick={() =>
                  act(async () => {
                    await api('/v1/tokens/' + t.id, 'DELETE');
                    if (t.id === issued?.id) dismiss();
                    await refresh();
                  })
                }
              >
                {t.revoked_at ? 'Revoked' : 'Revoke'}
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
