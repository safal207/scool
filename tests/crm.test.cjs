const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');const {join}=require('node:path');
const {createService}=require('../server/analytics-server.cjs');
const token='test-only-credential-0123456789abcdef';
const sample={alias:'Demo student',handle:'@demo_test',source:'telegram'};
async function setup(t){const dir=mkdtempSync(join(tmpdir(),'crm-test-'));let server,url;
 const config={dbPath:join(dir,'db.sqlite'),ownerToken:token,allowedOrigin:'https://safal207.github.io'};
 async function start(){server=createService(config);await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;}
 await start();t.after(async()=>{if(server.listening)await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});});
 const req=(path='',method='GET',body,auth=token,headers={})=>fetch(url+'/api/crm'+path,{method,headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const add=async()=>{const r=await req('','POST',sample);assert.equal(r.status,201);return (await r.json()).lead;};
 return {req,add,restart:async()=>{await new Promise(r=>server.close(r));await start();}};
}
test('every CRM route requires owner token; no public CORS',async t=>{
 const x=await setup(t);const lead=await x.add();
 for(const [path,method,body] of [['','GET'],['','POST',sample],['/'+lead.id,'GET'],['/'+lead.id,'PATCH',{}],['/'+lead.id,'DELETE']]){
  assert.equal((await x.req(path,method,body,'')).status,401);assert.equal((await x.req(path,method,body,'wrong')).status,401);
 }
 const r=await x.req('','GET',undefined,token,{Origin:'https://evil.example'});assert.equal(r.headers.get('access-control-allow-origin'),null);assert.equal(r.headers.get('cache-control'),'no-store');
});
test('create, update, history, persist and delete',async t=>{
 const x=await setup(t);const a=await x.add();assert.equal(a.stage,'new');assert.equal(a.revision,1);
 let r=await x.req('/'+a.id,'PATCH',{stage:'booked',lesson_date:'2026-12-10',revision:1});assert.equal(r.status,200);assert.equal((await r.json()).lead.revision,2);
 await x.restart();r=await x.req('/'+a.id);const data=await r.json();assert.equal(data.lead.stage,'booked');assert.deepEqual(data.history.map(h=>h.stage),['booked','new']);
 assert.equal((await x.req('/'+a.id,'DELETE',undefined,token,{'If-Match':'2'})).status,204);
 assert.equal((await x.req('/'+a.id)).status,404);assert.deepEqual((await (await x.req()).json()).leads,[]);
});
test('validation and booked date requirement',async t=>{
 const x=await setup(t);for(const v of [{...sample,email:'demo@example.invalid'},{...sample,alias:''},{...sample,handle:'https://example.invalid'},{...sample,source:'fake'}])assert.equal((await x.req('','POST',v)).status,400);
 const a=await x.add();for(const v of [{stage:'booked',lesson_date:'',revision:1},{stage:'booked',lesson_date:'2026-02-30',revision:1},{stage:'unknown',lesson_date:'',revision:1}])assert.equal((await x.req('/'+a.id,'PATCH',v)).status,400);
 assert.equal((await (await x.req('/'+a.id)).json()).history.length,1);
});
test('stale edits and deletes cannot silently overwrite',async t=>{
 const x=await setup(t);const a=await x.add();
 assert.equal((await x.req('/'+a.id,'PATCH',{stage:'contacted',lesson_date:'',revision:1})).status,200);
 assert.equal((await x.req('/'+a.id,'PATCH',{stage:'closed',lesson_date:'',revision:1})).status,409);
 assert.equal((await x.req('/'+a.id,'DELETE',undefined,token,{'If-Match':'1'})).status,409);
 assert.equal((await (await x.req('/'+a.id)).json()).lead.stage,'contacted');
});
