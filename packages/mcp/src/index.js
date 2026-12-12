import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';import {z} from 'zod';
const base=process.env.TAILSMITH_API_URL||'http://localhost:4000';const url=new URL(base);if(url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Remote API must use HTTPS');
const server=new McpServer({name:'tailsmith',title:'Bonsai',version:'0.1.0'});
async function request(path,method='GET',body){const response=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',authorization:'Bearer '+(process.env.TAILSMITH_API_TOKEN||'')},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const data=await response.json();return {isError:!response.ok,content:[{type:'text',text:JSON.stringify(data)}]}}
server.tool('list_bots','List paper bots and their persisted positions',{},()=>request('/v1/bots'));
server.tool('validate_strategy','Validate a bounded JSON strategy without executing code',{strategy:z.record(z.string(),z.unknown())},({strategy})=>request('/v1/strategies/validate','POST',strategy));
server.tool('create_bot','Create a stopped paper bot with $10,000 virtual USD. Never trades real assets.',{pool:z.string(),strategy:z.record(z.string(),z.unknown())},args=>request('/v1/bots','POST',args));
server.tool('control_bot','Start, pause, resume or stop a paper bot. Stop preserves positions; it does not sell them.',{id:z.string().uuid(),action:z.enum(['start','pause','resume','stop'])},({id,action})=>request('/v1/bots/'+id+'/'+action,'POST',{}));
server.tool('inspect_decisions','Read recent decisions, conditions, simulated fills and costs',{id:z.string().uuid()},({id})=>request('/v1/bots/'+id+'/decisions'));
server.tool('backtest_strategy','Run a historical simulation on CoinGecko Solana pool candles',{pool:z.string(),strategy:z.record(z.string(),z.unknown())},args=>request('/v1/backtests','POST',args));
await server.connect(new StdioServerTransport());
