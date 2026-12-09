import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {spawn} from 'node:child_process';import {template} from '@tailsmith/core';import {initialState,paperTick} from './paper.js';
test('Postgres persistence, transactional deduplication, API scopes and MCP protocol',{skip:!process.env.TEST_DATABASE_URL,timeout:30000},async()=>{
 process.env.DATABASE_URL=process.env.TEST_DATABASE_URL;const {db,migrate,lockedBot}=await import('./store.js');await migrate();
 const admin=randomUUID(),port=14567,env={...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,API_TOKEN:admin,PORT:String(port)};
 const child=spawn(process.execPath,['apps/api/src/server.js'],{env,stdio:'ignore'});const ids=[],tokenIds=[];let mcp;
 try{
  let ready=false;for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+port+'/health')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,100))}assert.ok(ready,'API started');
  const request=(path,method='GET',body,token=admin)=>fetch('http://127.0.0.1:'+port+path,{method,headers:{authorization:'Bearer '+token,...(body===undefined?{}:{'content-type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal((await request('/v1/bots','GET',undefined,'wrong')).status,401);
  const created=await request('/v1/bots','POST',{pool:'So11111111111111111111111111111111111111112',strategy:template});assert.equal(created.status,201);const {id}=await created.json();ids.push(id);
  assert.equal((await request('/v1/bots/'+id+'/start','POST',{})).status,200);
  await db.query("UPDATE bots SET state=jsonb_set(state,'{pending}','\"buy\"'::jsonb) WHERE id=$1",[id]);
  await request('/v1/bots/'+id+'/start','POST',{});assert.equal((await db.query('SELECT state FROM bots WHERE id=$1',[id])).rows[0].state.pending,'buy','repeated start is idempotent');
  const bars=Array.from({length:20},(_,i)=>[i*300,100,101,99,100,100]);
  const tick=()=>lockedBot(id,async(c,b)=>{const r=paperTick(template,b.state,bars,6000);if(r){await c.query('INSERT INTO decisions(bot_id,event_key,payload) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,String(r.decision.time),r.decision]);await c.query('UPDATE bots SET state=$2 WHERE id=$1',[id,r.state])}});
  await Promise.all([tick(),tick()]);await tick();assert.equal(Number((await db.query('SELECT count(*) FROM decisions WHERE bot_id=$1',[id])).rows[0].count),1);
  const row=(await db.query('SELECT state FROM bots WHERE id=$1',[id])).rows[0];assert.equal(row.state.lastCandle,5700);
  const tr=await request('/v1/tokens','POST',{name:'integration-test',scopes:['read']});const token=await tr.json();tokenIds.push(token.id);
  assert.equal((await request('/v1/bots','GET',undefined,token.token)).status,200);assert.equal((await request('/v1/bots/'+id+'/stop','POST',{},token.token)).status,403);
  const {Client}=await import('@modelcontextprotocol/sdk/client/index.js');const {StdioClientTransport}=await import('@modelcontextprotocol/sdk/client/stdio.js');mcp=new Client({name:'test',version:'1.0.0'});await mcp.connect(new StdioClientTransport({command:process.execPath,args:['packages/mcp/src/index.js'],env:{...process.env,TAILSMITH_API_URL:'http://127.0.0.1:'+port,TAILSMITH_API_TOKEN:token.token}}));assert.ok((await mcp.listTools()).tools.some(t=>t.name==='control_bot'));const listed=await mcp.callTool({name:'list_bots',arguments:{}});assert.equal(listed.isError,false);
  assert.equal((await request('/v1/tokens/'+token.id,'DELETE')).status,200);assert.equal((await request('/v1/bots','GET',undefined,token.token)).status,401);
  await request('/v1/bots/'+id+'/pause','POST',{});assert.equal((await db.query('SELECT status FROM bots WHERE id=$1',[id])).rows[0].status,'paused');
 }finally{await mcp?.close();child.kill('SIGTERM');await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));for(const id of ids){await db.query('DELETE FROM decisions WHERE bot_id=$1',[id]);await db.query('DELETE FROM bots WHERE id=$1',[id])}for(const id of tokenIds)await db.query('DELETE FROM agent_tokens WHERE id=$1',[id]);await db.end()}
});
