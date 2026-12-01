'use strict';
const {randomUUID}=require('node:crypto');
const STAGES=new Set(['new','contacted','booked','trial_done','student','closed']);
const SOURCES=new Set(['youtube','instagram','tiktok','telegram','direct','other']);
const own=(o,k)=>Object.hasOwn(o,k);
function exact(o,keys){return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));}
function dateOK(s){
  if(s==='')return true;
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
function aliasOK(s){return typeof s==='string'&&s===s.trim()&&s.length>=1&&s.length<=80&&!/[\u0000-\u001f\u007f]/.test(s);}
function handleOK(s){return typeof s==='string'&&(s===''||/^@[A-Za-z0-9_]{5,32}$/.test(s));}
function createCrm(db,now){
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS crm_leads(id TEXT PRIMARY KEY,alias TEXT NOT NULL,handle TEXT NOT NULL,source TEXT NOT NULL,stage TEXT NOT NULL,lesson_date TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,revision INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS crm_history(id INTEGER PRIMARY KEY,lead_id TEXT NOT NULL REFERENCES crm_leads(id) ON DELETE CASCADE,stage TEXT NOT NULL,lesson_date TEXT NOT NULL,at TEXT NOT NULL);');
  const list=db.prepare('SELECT * FROM crm_leads ORDER BY updated_at DESC,id');
  const get=db.prepare('SELECT * FROM crm_leads WHERE id=?');
  const history=db.prepare('SELECT stage,lesson_date,at FROM crm_history WHERE lead_id=? ORDER BY id DESC LIMIT 100');
  const count=db.prepare('SELECT count(*) AS n FROM crm_leads');
  const add=db.prepare('INSERT INTO crm_leads VALUES(?,?,?,?,?,?,?,?,1)');
  const edit=db.prepare('UPDATE crm_leads SET stage=?,lesson_date=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=?');
  const record=db.prepare('INSERT INTO crm_history(lead_id,stage,lesson_date,at) VALUES(?,?,?,?)');
  const trim=db.prepare('DELETE FROM crm_history WHERE lead_id=? AND id NOT IN(SELECT id FROM crm_history WHERE lead_id=? ORDER BY id DESC LIMIT 100)');
  const remove=db.prepare('DELETE FROM crm_leads WHERE id=?');
  const time=()=>new Date(now()).toISOString();
  function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}}
  async function body(req){
    if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']||''))return {error:415};
    if(Number(req.headers['content-length']||0)>2048){req.resume();return {error:413};}
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;if(size>2048)return {error:413};chunks.push(chunk);}
    try{return {value:JSON.parse(Buffer.concat(chunks).toString('utf8'))};}catch{return {error:400};}
  }
  async function handle(req,res,reply){
    const id=req.url==='/api/crm'?null:req.url.slice('/api/crm/'.length);
    if(req.method==='GET'){
      if(!id)return reply(res,200,{leads:list.all()});
      const lead=get.get(id);return lead?reply(res,200,{lead,history:history.all(id)}):reply(res,404,{error:'not_found'});
    }
    if(req.method==='DELETE'&&id){
      const existing=get.get(id);if(!existing)return reply(res,404,{error:'not_found'});
      const revision=Number(req.headers['if-match']);
      if(!Number.isSafeInteger(revision)||revision!==existing.revision)return reply(res,409,{error:'stale_revision'});
      remove.run(id);return reply(res,204);
    }
    if(!((req.method==='POST'&&!id)||(req.method==='PATCH'&&id)))return reply(res,405,{error:'method'});
    const b=await body(req);
    if(b.error)return reply(res,b.error,{error:'invalid_body'});
    const v=b.value;
    if(req.method==='POST'){
      if(!exact(v,['alias','handle','source'])||!aliasOK(v.alias)||!handleOK(v.handle)||!SOURCES.has(v.source))return reply(res,400,{error:'invalid_lead'});
      if(count.get().n>=1000)return reply(res,409,{error:'capacity'});
      const key=randomUUID(),at=time();
      transaction(()=>{add.run(key,v.alias,v.handle,v.source,'new','',at,at);record.run(key,'new','',at);});
      return reply(res,201,{lead:get.get(key)});
    }
    if(!exact(v,['stage','lesson_date','revision'])||!STAGES.has(v.stage)||!dateOK(v.lesson_date)||!Number.isSafeInteger(v.revision)||v.revision<1||(v.stage==='booked'&&!v.lesson_date))return reply(res,400,{error:'invalid_update'});
    const old=get.get(id);if(!old)return reply(res,404,{error:'not_found'});
    if(old.revision!==v.revision)return reply(res,409,{error:'stale_revision'});
    if(old.stage===v.stage&&old.lesson_date===v.lesson_date)return reply(res,200,{lead:old});
    const at=time();
    transaction(()=>{edit.run(v.stage,v.lesson_date,at,id,v.revision);record.run(id,v.stage,v.lesson_date,at);trim.run(id,id);});
    return reply(res,200,{lead:get.get(id)});
  }
  return {handle};
}
module.exports={createCrm};
