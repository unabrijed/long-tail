import test from 'node:test';import assert from 'node:assert/strict';import {paperTick,initialState} from './paper.js';import {template} from '@tailsmith/core';import {identify} from './auth.js';
const bars=n=>Array.from({length:n},(_,i)=>[i*300,100,101,99,100,100]);
const strategy={...template,entry:{field:'openPositions',op:'eq',value:0},exit:{field:'price',op:'gt',value:200}};
test('paper signal, next observed fill, and persisted checkpoint deduplication',()=>{const a=paperTick(strategy,initialState(),bars(20),6000);assert.equal(a.decision.fill,null);assert.equal(a.state.pending,'buy');const b=paperTick(strategy,JSON.parse(JSON.stringify(a.state)),bars(21),6300);assert.equal(b.decision.fill.side,'buy');assert.ok(b.state.cash<9900);assert.equal(paperTick(strategy,b.state,bars(21),6300),null)});
test('restart after data gap never fills missed intent',()=>{const a=paperTick(strategy,initialState(),bars(20),6000);const b=paperTick(strategy,a.state,bars(23),6900);assert.equal(b.decision.fill,null);assert.match(b.decision.executionNote,/no retroactive/)});
test('stale data fails closed',()=>assert.throws(()=>paperTick(strategy,initialState(),bars(20),6400),/fresh/));
test('waiting for the next bar is normal until its publication deadline', () => {
  const { state } = paperTick(strategy, initialState(), bars(20), 6000);
  assert.equal(paperTick(strategy, state, bars(20), 6299), null);
  assert.equal(paperTick(strategy, state, bars(20), 6399), null);
  assert.throws(() => paperTick(strategy, state, bars(20), 6421), /fresh/);
  assert.throws(() => paperTick(strategy, state, bars(21), 6421), /fresh/);
});
test('exit remains possible at exposure cap',()=>{const s={...initialState(),cash:0,quantity:100,cost:10000,pending:'sell',lastCandle:5700};const r=paperTick(strategy,s,bars(21),6300);assert.equal(r.decision.fill.side,'sell');assert.equal(r.state.closedTrades,1)});
test('authentication rejects missing and incorrect keys',async()=>{assert.equal(await identify('', 'secret',null),null);assert.equal(await identify('wrong','secret',null),null);assert.equal((await identify('secret','secret',null)).owner,'operator')});
