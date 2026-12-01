(() => {
'use strict';
const $=id=>document.getElementById(id);
const stages={new:'Новая заявка',contacted:'Связались',booked:'Пробное назначено',trial_done:'Пробное проведено',student:'Ученик',closed:'Закрыта'};
const sources={telegram:'Telegram',youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok',direct:'Прямой',other:'Другой'};
let token='',leads=[],selected=null,epoch=0,busy=false;
const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
for(const [v,label] of Object.entries(stages)){for(const id of ['stage','filter']){const o=el('option',label);o.value=v;$(id).append(o);}}
function status(s,error=false){$('status').textContent=s;$('status').classList.toggle('error',error);}
function reset(){epoch++;token='';leads=[];selected=null;$('workspace').hidden=true;$('detail').hidden=true;$('leads').replaceChildren();$('history').replaceChildren();$('detail-name').textContent='';$('counts').textContent='';$('confirm-delete').hidden=true;$('token').value='';$('add').reset();$('edit').reset();$('filter').value='all';}
async function request(path='',options={}){
  const res=await fetch('/api/crm'+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  if(!res.ok){const e=Error(({401:'Неверный или отозванный токен.',409:'Данные изменились или достигнут лимит. Обнови CRM.',400:'Проверь поля заявки.',429:'Слишком много запросов.'})[res.status]||'Запрос не выполнен.');e.code=res.status;throw e;}
  return res.status===204?null:res.json();
}
const json=(method,data)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
function render(){
  const filter=$('filter').value,container=$('leads');container.replaceChildren();
  $('counts').textContent=Object.entries(stages).map(([v,label])=>label+': '+leads.filter(x=>x.stage===v).length).join(' · ');
  const visible=leads.filter(x=>filter==='all'||x.stage===filter);
  if(!visible.length)container.append(el('p','Нет заявок по выбранному фильтру.'));
  for(const item of visible){
    const card=el('article');card.className='card';card.append(el('h3',item.alias),el('p',stages[item.stage]+' · '+sources[item.source]));
    if(item.lesson_date)card.append(el('p','Дата пробного: '+item.lesson_date));
    const b=el('button','Открыть: '+item.alias);b.type='button';b.addEventListener('click',()=>run(async e=>{const data=await request('/'+item.id);if(e!==epoch)return;show(data);status('Карточка открыта.');}));card.append(b);container.append(card);
  }
}
function show(data){selected=data.lead;$('detail').hidden=false;$('detail-name').textContent=selected.alias+(selected.handle?' · '+selected.handle:'');$('stage').value=selected.stage;$('date').value=selected.lesson_date;$('confirm-delete').hidden=true;$('history').replaceChildren();for(const h of data.history)$('history').append(el('li',h.at+' · '+stages[h.stage]+(h.lesson_date?' · '+h.lesson_date:'')));}
async function refresh(e){const data=await request();if(e!==epoch)return;leads=data.leads;render();}
async function run(fn){
 if(busy)return;busy=true;const e=epoch;
 try{await fn(e);}catch(err){if(e===epoch){if(err.code===401)reset();status(err.message,true);}}finally{busy=false;}
}
$('login').addEventListener('submit',ev=>{ev.preventDefault();if(busy)return;const value=$('token').value;reset();token=value;run(async e=>{await refresh(e);if(e!==epoch)return;$('workspace').hidden=false;status('CRM открыта.');});});
$('lock').addEventListener('click',()=>{reset();status('CRM закрыта.');});
$('filter').addEventListener('change',render);
$('add').addEventListener('submit',ev=>{ev.preventDefault();run(async e=>{await request('',json('POST',{alias:$('alias').value.trim(),handle:$('handle').value.trim(),source:$('source').value}));if(e!==epoch)return;$('add').reset();await refresh(e);if(e===epoch)status('Заявка добавлена.');});});
$('edit').addEventListener('submit',ev=>{ev.preventDefault();if(!selected)return;const id=selected.id;run(async e=>{await request('/'+id,json('PATCH',{stage:$('stage').value,lesson_date:$('date').value,revision:selected.revision}));if(e!==epoch)return;const data=await request('/'+id);if(e!==epoch)return;show(data);await refresh(e);if(e===epoch)status('Изменения сохранены.');});});
$('close-detail').addEventListener('click',()=>{if(busy)return;selected=null;$('detail').hidden=true;$('detail-name').textContent='';$('history').replaceChildren();$('confirm-delete').hidden=true;});
$('delete').addEventListener('click',()=>{$('confirm-delete').hidden=false;});
$('delete-no').addEventListener('click',()=>{$('confirm-delete').hidden=true;});
$('delete-yes').addEventListener('click',()=>{if(!selected)return;const id=selected.id,revision=selected.revision;run(async e=>{await request('/'+id,{method:'DELETE',headers:{'If-Match':String(revision)}});if(e!==epoch)return;selected=null;$('detail').hidden=true;$('detail-name').textContent='';$('history').replaceChildren();$('confirm-delete').hidden=true;await refresh(e);if(e===epoch)status('Заявка и история удалены.');});});
})();
