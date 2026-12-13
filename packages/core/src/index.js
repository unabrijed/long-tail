export { historyWindow, earliestDate } from './history.js';

export const defaultMarket = Object.freeze({
  name: 'SOL / USDC',
  dex: 'Orca',
  address: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE',
});
// Fixed UTC dates let the two clients and Studio replay exactly the same week.
export const demoHistory = '2026-12-01..2026-12-07';

export function sma(values, period) {
  if (!Number.isInteger(period) || period < 1) throw new Error('Invalid period');
  return values.length < period ? null : values.slice(-period).reduce((a,b)=>a+b,0)/period;
}
export function ema(values, period) {
  if(values.length<period) return null;
  let value=sma(values.slice(0,period),period), alpha=2/(period+1);
  for(const next of values.slice(period)) value=next*alpha+value*(1-alpha);
  return value;
}
export function rsi(values,period=14) {
  if(values.length<=period)return null;
  let gain=0,loss=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gain+=Math.max(d,0);loss+=Math.max(-d,0)}
  gain/=period;loss/=period;
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];gain=(gain*(period-1)+Math.max(d,0))/period;loss=(loss*(period-1)+Math.max(-d,0))/period}
  return loss===0?(gain===0?50:100):100-100/(1+gain/loss);
}
// Seed with the same SMA and Wilder averages used by ema() and rsi().
// Each completed candle advances these values exactly once, in time order.
function runningEma(period) {
  let count = 0, value = 0;
  const alpha = 2 / (period + 1);
  return (price) => {
    if (count < period) {
      value += price;
      if (++count < period) return null;
      value /= period;
    } else {
      value = price * alpha + value * (1 - alpha);
    }
    return value;
  };
}

export function makeIndicators() {
  const fast = runningEma(9), slow = runningEma(21);
  let previous, changes = 0, gain = 0, loss = 0;
  return (price) => {
    if (previous !== undefined) {
      const up = Math.max(price - previous, 0), down = Math.max(previous - price, 0);
      if (++changes <= 14) {
        gain += up;
        loss += down;
        if (changes === 14) {
          gain /= 14;
          loss /= 14;
        }
      } else {
        gain = (gain * 13 + up) / 14;
        loss = (loss * 13 + down) / 14;
      }
    }
    previous = price;
    const strength = changes < 14 ? null : loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
    return { rsi: strength, emaFast: fast(price), emaSlow: slow(price) };
  };
}

const fields=new Set(['price','rsi','emaFast','emaSlow','openPositions','closedTrades','unrealizedPnl','barsSinceClose']);
export function validate(strategy) {
  if (!strategy || strategy.version !== 1) throw new Error('Strategy version must be 1');
  if (typeof strategy.name !== 'string' || !strategy.name.trim()) throw new Error('Name required');
  if (strategy.name.length > 80 || /[\u0000-\u001f\u007f]/.test(strategy.name))
    throw new Error('Use a strategy name up to 80 characters.');
  for (const key of ['orderUsd', 'maxExposureUsd'])
    if (!Number.isFinite(strategy[key]) || strategy[key] <= 0) throw new Error(key + ' must be positive');
  // Each condition produces one decision record per bar. Bound the total even
  // for nested rules supplied by JSON, imported strategies and agent clients.
  let count = 0;
  function walk(rule, depth = 0) {
    if (++count > 64) throw new Error('Use up to 64 conditions and groups per strategy.');
    if (depth > 8) throw new Error('Rule nesting exceeds limit');
    if (rule?.all || rule?.any) {
      const rows = rule.all || rule.any;
      if (!Array.isArray(rows) || !rows.length || rows.length > 20 || (rule.all && rule.any))
        throw new Error('Invalid condition group');
      rows.forEach(child => walk(child, depth + 1));
      return;
    }
    if (!fields.has(rule?.field) || !['lt','gt','eq','lte','gte'].includes(rule.op) || !Number.isFinite(rule.value))
      throw new Error('Invalid condition');
  }
  walk(strategy.entry);
  walk(strategy.exit);
  return strategy;
}
export function evaluate(rule,context){
  if(rule.all||rule.any){const children=(rule.all||rule.any).map(x=>evaluate(x,context));return {passed:rule.all?children.every(x=>x.passed):children.some(x=>x.passed),children}}
  const actual=context[rule.field];const passed=Number.isFinite(actual)&&({lt:()=>actual<rule.value,gt:()=>actual>rule.value,eq:()=>actual===rule.value,lte:()=>actual<=rule.value,gte:()=>actual>=rule.value}[rule.op]?.()??false);
  return {field:rule.field,op:rule.op,value:rule.value,actual:actual??null,passed};
}
export const template={version:1,name:'RSI recovery',orderUsd:100,maxExposureUsd:1000,entry:{all:[{field:'rsi',op:'lt',value:30},{field:'openPositions',op:'eq',value:0},{field:'barsSinceClose',op:'gte',value:3}]},exit:{any:[{field:'rsi',op:'gt',value:65},{field:'unrealizedPnl',op:'lte',value:-5}]}};
export function backtest(strategy,input,{capital=10000,feeBps=30,slippageBps=50}={}){
 validate(strategy);
 if(!Number.isFinite(capital)||capital<=0||![feeBps,slippageBps].every(x=>Number.isFinite(x)&&x>=0&&x<10000))throw new Error('Invalid simulation assumptions');
 const candles=[...input].sort((a,b)=>a[0]-b[0]);
 for(let i=0;i<candles.length;i++){const c=candles[i];if(c.length<6||!c.every(Number.isFinite)||c.slice(1,5).some(x=>x<=0)||c[5]<0||(i&&c[0]===candles[i-1][0]))throw new Error('Invalid or duplicate candle')}
 if(candles.length<16)throw new Error('At least 16 candles required');
 let cash=capital,quantity=0,cost=0,closed=0,lastClose=-100000,peak=capital,drawdown=0,pending=null;
 const decisions=[],fills=[],equity=[];const fee=feeBps/10000,slip=slippageBps/10000;
 const indicators = makeIndicators();
 for(let i=0;i<candles.length;i++){
  const [time,open,high,low,close]=candles[i];
  if(pending&&candles[i][5]>0){
   if(pending==='buy'){const spend=Math.min(strategy.orderUsd,cash/(1+fee),Math.max(0,strategy.maxExposureUsd-quantity*open));if(spend>0){const price=open*(1+slip),amount=spend/price;cash-=spend*(1+fee);quantity+=amount;cost+=spend*(1+fee);fills.push({time,side:'buy',price,quantity:amount,fee:spend*fee})}}
   if(pending==='sell'&&quantity>0){const price=open*(1-slip),gross=quantity*price;cash+=gross*(1-fee);fills.push({time,side:'sell',price,quantity,fee:gross*fee,pnl:gross*(1-fee)-cost});quantity=0;cost=0;closed++;lastClose=i}
  }
  pending=null;
  const context={price:close,...indicators(close),openPositions:quantity>0?1:0,closedTrades:closed,unrealizedPnl:quantity?((quantity*close-cost)/cost)*100:0,barsSinceClose:i-lastClose};
  const entry=evaluate(strategy.entry,context),exit=evaluate(strategy.exit,context);
  let reason='Entry conditions not met';
  if(quantity>0&&exit.passed){pending='sell';reason='Exit conditions met'}
  else if(entry.passed){if(quantity*close>=strategy.maxExposureUsd)reason='Exposure limit reached';else if(cash<1)reason='Insufficient paper balance';else{pending='buy';reason='Entry conditions met'}}
  const value=cash+quantity*close;peak=Math.max(peak,value);drawdown=Math.max(drawdown,(peak-value)/peak*100);equity.push({time,value});
  decisions.push({time,action:pending||'wait',reason,context,entry,exit});
 }
 return {mode:'historical simulation',assumptions:{capital,feeBps,slippageBps,execution:'Next candle open; zero-volume candles do not fill',historicalLiquidity:'Not evaluated'},equity,decisions,fills,summary:{netPnl:equity.at(-1).value-capital,maxDrawdown:drawdown,closedTrades:closed,openQuantity:quantity,cash}};
}

// CoinGecko supplies completed 5m candles. Only use full, UTC-aligned groups
// so neither partial edge bars nor holes affect the chart or simulation.
export const periods = Object.freeze({ '5m': 300, '15m': 900, '1h': 3600 });
export function candlesAt(candles, timeframe='5m') {
  if (!Object.hasOwn(periods,timeframe) || typeof timeframe !== 'string') throw Error('Choose 5m, 15m or 1h');
  if (timeframe==='5m') return candles;
  const period = periods[timeframe];
  const rows=[];
  let bar=null, expected;
  for (const [time,open,high,low,close,volume] of candles) {
    if (time!==expected) bar=null;
    expected=time+300;
    if (time%period===0) bar=[time,open,high,low,close,volume];
    else if (bar) {
      bar[2]=Math.max(bar[2],high);
      bar[3]=Math.min(bar[3],low);
      bar[4]=close;
      bar[5]+=volume;
    }
    if (bar && time+300===bar[0]+period) {
      rows.push(bar);
      bar=null;
    }
  }
  return rows;
}

export { portfolio } from './portfolio.js';
