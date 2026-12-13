import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';

const strategy = z.record(z.string(), z.unknown());
const target = {
  pool: z.string().optional().describe('Solana pool address from search_markets. Omit for a bound market.'),
  strategy: strategy.optional().describe('Strategy JSON. Omit for a bound strategy.'),
};

export function createServer(request, scopes) {
  const server = new McpServer({ name: 'tailsmith', title: 'Bonsai', version: '0.2.0' });
  async function call(...args) {
    const { ok, data } = await request(...args);
    return { isError: !ok, content: [{ type: 'text', text: JSON.stringify(data) }] };
  }
  server.tool(
    'get_context',
    'Read the permitted market, strategy snapshot and permissions for this connection.',
    {},
    () => call('/v1/agent/context'),
  );
  server.tool(
    'search_markets',
    'Find public Solana markets by ticker, pair, or mint. Confirm ambiguous symbols before choosing a pool.',
    { query: z.string().max(100) },
    ({ query }) => call('/v1/pools?q=' + encodeURIComponent(query)),
  );
  server.tool('list_bots', 'List accessible paper bots and their positions', {}, () => call('/v1/bots'));
  server.tool(
    'validate_strategy',
    'Check strategy syntax without executing it',
    { strategy },
    ({ strategy }) => call('/v1/strategies/validate', 'POST', strategy),
  );
  if (!scopes || scopes.includes('strategy:write')) {
    server.tool(
      'create_bot',
      'Create a stopped paper bot with $10,000 virtual USD. Use get_context to see defaults.',
      target,
      (args) => call('/v1/bots', 'POST', args),
    );
  }
  if (!scopes || scopes.includes('bots:control')) {
    server.tool(
      'control_bot',
      'Start, pause, resume or stop a paper bot. Stop preserves positions.',
      { id: z.string().uuid(), action: z.enum(['start', 'pause', 'resume', 'stop']) },
      ({ id, action }) => call('/v1/bots/' + id + '/' + action, 'POST', {}),
    );
  }
  server.tool(
    'inspect_decisions',
    'Read recent decisions, conditions, simulated fills and costs',
    { id: z.string().uuid() },
    ({ id }) => call('/v1/bots/' + id + '/decisions'),
  );
  server.tool(
    'backtest_strategy',
    'Backtest completed candles using the connection’s timeframe or 5m by default. Call with {} for a bound market and strategy, or use get_context to check required inputs. Returns summary and up to ten recent fills.',
    {
      ...target,
      timeframe: z.enum(['5m', '15m', '1h']).optional(),
      history: z
        .string()
        .max(22)
        .optional()
        .describe(
          'Use the connection default, or override with recent, 1d to 30d, or YYYY-MM-DD..YYYY-MM-DD (inclusive UTC dates, up to 30 days).',
        ),
    },
    (args) => call('/v1/backtests', 'POST', { ...args, detail: 'summary' }),
  );
  return server;
}

// Do not reuse createServer with a read-only scope here. That scope can see private bots.
export function createDemoServer(context, run) {
  const server = new McpServer({ name: 'bonsai-demo', title: 'Bonsai demo', version: '1.0.0' });
  const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
  const result = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });
  server.registerTool(
    'get_context',
    {
      description: 'Read the fixed Solana pool, UTC week, RSI strategy and permitted intervals.',
      inputSchema: z.strictObject({}),
      annotations,
    },
    () => result(context),
  );
  server.registerTool(
    'backtest_strategy',
    {
      description:
        'Replay the fixed strategy on completed CoinGecko candles. Compare runs only if inputSha256 matches. Net P&L includes fees and open positions. maxDrawdown is a percentage. Times are UTC Unix seconds. Cite the pool URL and label results as simulated.',
      inputSchema: z.strictObject({ timeframe: z.enum(context.timeframes) }),
      annotations,
    },
    async ({ timeframe }) => result(await run(timeframe)),
  );
  return server;
}

// One stateless transport per POST. The caller chooses a separate tool registry per endpoint.
export async function handleMcp(body, headers, server) {
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const httpHeaders = new Headers();
  for (const name of ['accept', 'content-type', 'mcp-protocol-version']) {
    if (headers[name]) httpHeaders.set(name, headers[name]);
  }
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(
      new Request('http://localhost/mcp', { method: 'POST', headers: httpHeaders }),
      { parsedBody: body },
    );
    return {
      status: response.status,
      type: response.headers.get('content-type'),
      body: await response.text(),
    };
  } finally {
    await server.close();
  }
}
