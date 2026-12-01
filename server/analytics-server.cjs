'use strict';
const http=require('node:http');
const {DatabaseSync}=require('node:sqlite');
const {createHash,timingSafeEqual}=require('node:crypto');
const fs=require('node:fs');
const {createCrm}=require('./crm.cjs');
const path=require('node:path');
const SOURCES=new Set(['youtube','instagram','tiktok','telegram','direct','other']);
const EVENTS=new Set(['page_view','video_start','video_complete','lesson_start','lesson_complete','landing_open','telegram_click']);
const hash=value=>createHash('sha256').update(value).digest();
function validEvent(v){
  return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===3&&
    ['event','page','source'].every(k=>Object.hasOwn(v,k))&&EVENTS.has(v.event)&&SOURCES.has(v.source)&&
    (v.page==='lesson'||v.page==='landing')&&
    (v.event==='page_view'||(v.event==='telegram_click'?v.page==='landing':v.page==='lesson'));
}
function createService({dbPath,ownerToken,allowedOrigin,retentionDays=90,now=()=>Date.now(),rateLimit=120,globalLimit=3000}){
  if(typeof ownerToken!=='string'||! /^[\x21-\x7e]{32,256}$/.test(ownerToken))throw Error('Set a high-entropy OWNER_TOKEN (32-256 ASCII non-space characters).');
  const origin=new URL(allowedOrigin);
  if(origin.protocol!=='https:'||origin.origin!==allowedOrigin)throw Error('ALLOWED_ORIGIN must be an exact HTTPS origin, without path or trailing slash.');
  if(!Number.isInteger(retentionDays)||retentionDays<1||retentionDays>90)throw Error('RETENTION_DAYS must be 1..90.');
  if(!dbPath)throw Error('DB_PATH required');
  const ownerHash=hash(ownerToken);
  const db=new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS daily(date TEXT NOT NULL,source TEXT NOT NULL,page TEXT NOT NULL,event TEXT NOT NULL,count INTEGER NOT NULL CHECK(count>=0 AND count<=1000000000),PRIMARY KEY(date,source,page,event));');
  const crm=createCrm(db,now);
  const increment=db.prepare('INSERT INTO daily(date,source,page,event,count) VALUES(?,?,?,?,1) ON CONFLICT(date,source,page,event) DO UPDATE SET count=count+1 WHERE count<1000000000');
  const prune=db.prepare('DELETE FROM daily WHERE date < ?');
  const report=db.prepare('SELECT date,source,page,event,count FROM daily ORDER BY date,source,page,event');
  const root=path.resolve(__dirname,'..');
  const assets={'/owner.html':['owner.html','text/html; charset=utf-8'],'/owner-dashboard.js':['owner-dashboard.js','text/javascript; charset=utf-8'],'/crm.html':['crm.html','text/html; charset=utf-8'],'/crm.js':['crm.js','text/javascript; charset=utf-8']};
  let minute=-1,total=0;const clients=new Map();
  function limit(req,kind,max,global=false){
    const t=Math.floor(now()/60000);
    if(t!==minute){minute=t;total=0;clients.clear();}
    if(global&&++total>globalLimit)return false;
    const key=kind+'|'+(req.socket.remoteAddress||'unknown');
    if(!clients.has(key)&&clients.size>=10000)return false;
    const count=(clients.get(key)||0)+1;clients.set(key,count);return count<=max;
  }
  function clean(){prune.run(new Date(now()-(retentionDays-1)*86400000).toISOString().slice(0,10));}
  function reply(res,code,body){
    res.statusCode=code;
    if(body===undefined){res.end();return;}
    res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(body));
  }
  function headers(res){
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  }
  const server=http.createServer(async(req,res)=>{
    headers(res);
    try{
      const pathname=req.url;
      if(pathname==='/health'&&req.method==='GET')return reply(res,200,{service:'ai-path-analytics'});
      if(Object.hasOwn(assets,pathname)&&req.method==='GET'){
        const [file,type]=assets[pathname];res.setHeader('Content-Type',type);return res.end(fs.readFileSync(path.join(root,file)));
      }
      if(pathname==='/api/events'){
        if(!limit(req,'events',rateLimit,true)){res.setHeader('Retry-After','60');return reply(res,429,{error:'rate_limited'});}
        if(req.headers.origin!==allowedOrigin)return reply(res,403,{error:'origin_denied'});
        res.setHeader('Access-Control-Allow-Origin',allowedOrigin);res.setHeader('Vary','Origin');
        if(req.method==='OPTIONS'){
          if(req.headers['access-control-request-method']!=='POST')return reply(res,405,{error:'method'});
          res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');return reply(res,204);
        }
        if(req.method!=='POST')return reply(res,405,{error:'method'});
        if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']||''))return reply(res,415,{error:'content_type'});
        if(Number(req.headers['content-length']||0)>1024){req.resume();return reply(res,413,{error:'too_large'});}
        let size=0;const chunks=[];let tooLarge=false;
        for await(const chunk of req){size+=chunk.length;if(size>1024){tooLarge=true;break;}chunks.push(chunk);}
        if(tooLarge){if(!res.destroyed)reply(res,413,{error:'too_large'});return;}
        let v;try{v=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return reply(res,400,{error:'invalid_json'});}
        if(!validEvent(v))return reply(res,400,{error:'invalid_event'});
        clean();increment.run(new Date(now()).toISOString().slice(0,10),v.source,v.page,v.event);return reply(res,204);
      }
      if(pathname==='/api/crm'||/^\/api\/crm\/[a-f0-9-]{36}$/.test(pathname)){
        if(!limit(req,'crm',60)){res.setHeader('Retry-After','60');return reply(res,429,{error:'rate_limited'});}
        const auth=req.headers.authorization||'';
        if(!auth.startsWith('Bearer ')||!timingSafeEqual(hash(auth.slice(7)),ownerHash))return reply(res,401,{error:'unauthorized'});
        return await crm.handle(req,res,reply);
      }
      if(pathname==='/api/report'){
        if(req.method!=='GET')return reply(res,405,{error:'method'});
        if(!limit(req,'report',30)){res.setHeader('Retry-After','60');return reply(res,429,{error:'rate_limited'});}
        const auth=req.headers.authorization||'';
        if(!auth.startsWith('Bearer ')||!timingSafeEqual(hash(auth.slice(7)),ownerHash))return reply(res,401,{error:'unauthorized'});
        clean();return reply(res,200,{schema:1,rows:report.all()});
      }
      return reply(res,404,{error:'not_found'});
    }catch{if(!res.headersSent&&!res.destroyed)reply(res,500,{error:'internal'});else if(!res.writableEnded)res.end();}
  });
  server.requestTimeout=10000;server.headersTimeout=5000;server.maxHeadersCount=40;
  const timer=setInterval(()=>{try{clean();}catch{}},3600000);timer.unref();
  server.on('close',()=>{clearInterval(timer);db.close();});
  clean();return server;
}
if(require.main===module){
  const server=createService({dbPath:process.env.DB_PATH,ownerToken:process.env.OWNER_TOKEN,allowedOrigin:process.env.ALLOWED_ORIGIN,retentionDays:Number(process.env.RETENTION_DAYS||90)});
  server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1',()=>console.log('AI PATH analytics service listening'));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close());
}
module.exports={createService,validEvent};
