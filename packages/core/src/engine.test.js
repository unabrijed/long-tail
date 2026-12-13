import test from 'node:test';import assert from 'node:assert/strict';import {sma,rsi,backtest,template,evaluate} from './index.js';
test('indicator warmup and neutral flat RSI',()=>{assert.equal(sma([1,2],3),null);assert.equal(rsi(Array(15).fill(10)),50);assert.equal(rsi(Array.from({length:16},(_,i)=>i+1)),100)});
test('unknown indicator cannot satisfy condition',()=>assert.equal(evaluate({field:'rsi',op:'lt',value:30},{rsi:null}).passed,false));
const candles=Array.from({length:40},(_,i)=>[i*300,100+i,102+i,99+i,101+i,1000]);
test('signals fill only on next candle and charge fees',()=>{const s={...template,entry:{field:'openPositions',op:'eq',value:0},exit:{field:'price',op:'gt',value:10000}};const r=backtest(s,candles);assert.equal(r.fills[0].time,300);assert.equal(r.fills[0].price,101*1.005);assert.equal(r.fills.length,1);assert.ok(r.summary.cash<9900)});
test('duplicate candles rejected',()=>assert.throws(()=>backtest(template,[...candles,candles[0]]),/duplicate/));
test('future data does not change earlier decisions',()=>{const a=backtest(template,candles);const b=backtest(template,candles.slice(0,30));assert.deepEqual(a.decisions.slice(0,30),b.decisions)});

test('backtest intervals use only whole aligned periods and sum volume',async()=>{
 const {candlesAt}=await import('./index.js');
 assert.deepEqual(candlesAt(candles.slice(1,8),'15m'),[[900,103,107,102,106,3000]]);
 assert.equal(candlesAt(candles,'1h').length,3);
 assert.deepEqual(candlesAt([candles[0],candles[2]],'15m'),[]);
 assert.equal(candlesAt(candles,'5m'),candles);
 assert.throws(()=>candlesAt(candles,'4h'),/Choose/);
});

test('nested strategies have a total work limit and decisions omit unrecognized fields', () => {
  const condition = {field:'price',op:'gt',value:1,privateNote:'should never leave the editor'};
  const group = {all:Array(16).fill(condition)};
  assert.throws(()=>backtest({...template,entry:{any:Array(4).fill(group)}},candles),/64 conditions/);
  assert.throws(()=>backtest({...template,entry:{...group,any:[condition]}},candles),/Invalid condition group/);
  assert.throws(()=>backtest({...template,name:'x'.repeat(81)},candles),/80 characters/);
  assert.equal(evaluate(condition,{price:2}).privateNote,undefined);
});
