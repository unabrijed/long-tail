import { apiBase } from './api-url';
import { defaultMarket, demoHistory } from '@tailsmith/core';

export const demoPrompt =
  'Use bonsai_demo to check the scope, then backtest 5m and 15m. Verify the candle hashes match. Which interval had less drawdown, and what did it cost in net P&L? Explain the last simulated fill, include fees and cite the pool and UTC dates.';

// Stateless Streamable HTTP. Only private /mcp requests may carry a credential.
async function connect({ token, signal }) {
  let next = 1;
  const endpoint = apiBase + (token ? '/mcp' : '/mcp/demo');
  async function rpc(method, params, notification = false) {
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        ...(token ? { authorization: 'Bearer ' + token } : {}),
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: notification ? undefined : next++, method, params }),
      signal,
    });
    if (notification && response.ok) return;
    if (!response.headers.get('content-type')?.includes('application/json'))
      throw Error('MCP service unavailable. Please retry.');
    const data = await response.json();
    if (!response.ok || data.error)
      throw Error(data.error?.message || data.error || 'Unable to confirm MCP access');
    return data.result;
  }
  await rpc('initialize', {
    protocolVersion: '2025-06-18',
    clientInfo: { name: 'Bonsai Studio', version: '1' },
    capabilities: {},
  });
  await rpc('notifications/initialized', {}, true);
  return async (name, args = {}) => {
    const result = await rpc('tools/call', { name, arguments: args });
    const text = result.content?.[0]?.text;
    if (result.isError) throw Error(text || 'Unable to complete MCP request.');
    return JSON.parse(text);
  };
}

export async function testConnection(token, onInitialized) {
  if (!token) throw Error('An issued agent token is required.');
  const call = await connect({ token, signal: AbortSignal.timeout(15000) });
  onInitialized();
  return call('get_context');
}

export async function compareDemo(signal, progress) {
  const call = await connect({ signal });
  const { target } = await call('get_context');
  if (target.pool !== defaultMarket.address || target.history !== demoHistory)
    throw Error('The demo setup has changed. Refresh the page to continue.');
  progress('Loading candles');
  const runs = [];
  for (const timeframe of ['5m', '15m']) {
    if (runs.length) progress('Comparing runs');
    const run = await call('backtest_strategy', { timeframe });
    const { context } = run;
    if (
      context.pool !== target.pool ||
      context.history !== target.history ||
      context.timeframe !== timeframe ||
      context.partial ||
      !context.inputSha256 ||
      (runs.length && runs[0].context.inputSha256 !== context.inputSha256)
    )
      throw Error('The runs do not share a complete candle history. Please retry.');
    runs.push(run);
  }
  return runs;
}
