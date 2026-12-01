const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {createService}=require('../server/analytics-server.cjs');
const token='test-only-credential-0123456789abcdef';
const origin='https://safal207.github.io';
const example={event:'lesson_start',page:'lesson',source:'youtube'};
async function setup(t,opts={}){
 const dir=mkdtempSync(join(tmpdir(),'school-test-'));let clock=Date.UTC(2026,11,1);
 let s;const config={dbPath:join(dir,'db.sqlite'),ownerToken:token,allowedOrigin:origin,now:()=>clock,...opts};
 t.after(async()=>{if(s?.listening)await new Promise(r=>s.close(r));rmSync(dir,{recursive:true,force:true});});
 async function start(){s=createService(config);await new Promise(r=>s.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+s.address().port;}
 let url=await start();
 const req=(route,options={})=>fetch(url+route,options);
 const event=(v=example,extra={})=>req('/api/events',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...extra},body:JSON.stringify(v)});
 const report=(auth=token)=>req('/api/report',{headers:{Authorization:'Bearer '+auth}});
 return {req,event,report,advance:days=>clock+=days*86400000,restart:async()=>{await new Promise(r=>s.close(r));url=await start();}};
}
test('accept valid events; aggregate and protect report',async t=>{
 const x=await setup(t);assert.equal((await x.event()).status,204);assert.equal((await x.event()).status,204);
 assert.equal((await x.req('/api/report')).status,401);assert.equal((await x.report('wrong')).status,401);
 const r=await x.report();assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(await r.json(),{schema:1,rows:[{date:'2026-12-01',source:'youtube',page:'lesson',event:'lesson_start',count:2}]});
});
test('CORS allowlist and preflight; report has no public CORS',async t=>{
 const x=await setup(t);const r=await x.req('/api/events',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
 assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),origin);
 assert.equal((await x.event(example,{Origin:'https://evil.example'})).status,403);
 assert.equal((await x.report()).headers.get('access-control-allow-origin'),null);
});
test('invalid inputs never counted',async t=>{
 const x=await setup(t);
 for(const v of [{...example,email:'private@example.com'},{...example,source:'unknown'},{...example,page:'landing'},null])assert.equal((await x.event(v)).status,400);
 assert.equal((await x.req('/api/events',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{'})).status,400);
 assert.equal((await x.event(example,{'Content-Type':'text/plain'})).status,415);
 assert.equal((await x.event({...example,source:'x'.repeat(2000)})).status,413);
 assert.deepEqual((await (await x.report()).json()).rows,[]);
});
test('persistence after restart and retention pruning',async t=>{
 const x=await setup(t,{retentionDays:2});await x.event();await x.restart();
 assert.equal((await (await x.report()).json()).rows[0].count,1);x.advance(2);
 assert.deepEqual((await (await x.report()).json()).rows,[]);
});
test('rate limit and no arbitrary files',async t=>{
 const x=await setup(t,{rateLimit:2});assert.equal((await x.event()).status,204);assert.equal((await x.event()).status,204);
 assert.equal((await x.event()).status,429);assert.equal((await x.req('/server/analytics-server.cjs')).status,404);
 assert.equal((await x.req('/owner.html')).status,200);assert.equal((await x.req('/owner-dashboard.js')).status,200);
});
test('rejects unsafe configuration',()=>{
 assert.throws(()=>createService({ownerToken:'short',allowedOrigin:origin,dbPath:':memory:'}));
 assert.throws(()=>createService({ownerToken:token,allowedOrigin:'*',dbPath:':memory:'}));
});
