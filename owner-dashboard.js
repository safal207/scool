(() => {
  'use strict';
  const SOURCES = {youtube:'YouTube',instagram:'Instagram',tiktok:'TikTok',telegram:'Telegram',direct:'Прямые',other:'Другие'};
  const EVENTS = ['page_view','video_start','video_complete','lesson_start','lesson_complete','landing_open','telegram_click'];
  const STAGES = [
    ['Просмотры урока','page_view','lesson'], ['Запуски видео','video_start','lesson'],
    ['Просмотры до конца','video_complete','lesson'], ['Начали урок','lesson_start','lesson'],
    ['Завершили урок','lesson_complete','lesson'], ['Переходы к записи','landing_open','lesson'],
    ['Просмотры лендинга','page_view','landing'], ['Клики Telegram','telegram_click','landing']
  ];
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  function dateOK(s) {
    if(typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d=new Date(s+'T00:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===s;
  }
  function parse(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== 2 ||
      data.schema !== 1 || !Array.isArray(data.rows) || data.rows.length>10000) throw Error('Ожидается объект schema: 1 и rows (до 10 000 строк).');
    const seen=new Set();
    return data.rows.map((r,i)=>{
      const keys=['date','source','page','event','count'];
      const fail=()=>{throw Error('Некорректная или повторная строка №'+(i+1)+'. Проверь формат шаблона.');};
      if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==5||!keys.every(k=>own(r,k)))fail();
      if(!dateOK(r.date)||!own(SOURCES,r.source)||!['lesson','landing'].includes(r.page)||
         !EVENTS.includes(r.event)||!Number.isSafeInteger(r.count)||r.count<0||r.count>1000000000)fail();
      if(r.event==='telegram_click'&&r.page!=='landing')fail();
      if(!['page_view','telegram_click'].includes(r.event)&&r.page!=='lesson')fail();
      const key=[r.date,r.source,r.page,r.event].join('|');
      if(seen.has(key))fail();seen.add(key);
      return {date:r.date,source:r.source,page:r.page,event:r.event,count:r.count};
    });
  }
  function summarize(rows, filters={}) {
    const {from='',to='',source='all'}=filters;
    if((from&&!dateOK(from))||(to&&!dateOK(to))||(from&&to&&from>to)||(source!=='all'&&!own(SOURCES,source)))throw Error('Проверь период и источник.');
    const filtered=rows.filter(r=>(!from||r.date>=from)&&(!to||r.date<=to)&&(source==='all'||r.source===source));
    const sum=(event,page,src)=>filtered.reduce((n,r)=>n+(r.event===event&&r.page===page&&(!src||r.source===src)?r.count:0),0);
    const stages=STAGES.map(([label,event,page])=>({label,count:sum(event,page)}));
    const channels=Object.keys(SOURCES).filter(s=>source==='all'||s===source).map(s=>({
      source:s,label:SOURCES[s],views:sum('page_view','lesson',s),starts:sum('lesson_start','lesson',s),
      completes:sum('lesson_complete','lesson',s),clicks:sum('telegram_click','landing',s)}));
    return {matched:filtered.length,stages,channels,lessonRatio:ratio(stages[4].count,stages[3].count),
      clickRatio:ratio(stages[7].count,stages[6].count)};
  }
  function ratio(n,d){return d>0?n/d*100:null;}
  if(typeof module!=='undefined'&&module.exports){module.exports={parse,summarize,dateOK,ratio};return;}
  const $=id=>document.getElementById(id);
  const number=new Intl.NumberFormat('ru-RU');
  const percent=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1});
  let rows=null,revision=0;
  function element(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
  function status(text,err=false){$('status').textContent=text;$('status').classList.toggle('error',err);}
  function resetFilter(){ $('from').value='';$('to').value='';$('source').value='all'; }
  function metric(label,value,detail){
    const box=element('div',undefined,'metric');
    box.append(element('strong',value),element('span',label),element('span',detail));return box;
  }
  function render(){
    const m=$('metrics'),f=$('funnel'),c=$('channels');m.replaceChildren();f.replaceChildren();c.replaceChildren();
    $('filter-status').textContent='';$('filter-status').classList.remove('error');
    let stats=null;
    try{if(rows!==null)stats=summarize(rows,{from:$('from').value,to:$('to').value,source:$('source').value});}
    catch(e){$('filter-status').textContent=e.message;$('filter-status').classList.add('error');}
    const available=!!stats&&stats.matched>0;
    const n=i=>available?number.format(stats.stages[i].count):'—';
    const p=value=>available&&value!==null?percent.format(value)+'%':'—';
    m.append(metric('Просмотры урока',n(0),'События page_view'),
      metric('Начали обучение',n(3),'События lesson_start'),
      metric('Завершили обучение',n(4),'События lesson_complete'),
      metric('Клики Telegram',n(7),'Не подтверждённые записи'),
      metric('Завершения / старты',p(stats?.lessonRatio??null),'Отношение событий'),
      metric('Клики / просмотры лендинга',p(stats?.clickRatio??null),'Отношение событий'));
    if(!available){
      const msg=rows===null?'Загрузи отчёт, чтобы увидеть статистику.':stats?'Нет строк за выбранный период.':'Исправь фильтры.';
      f.append(element('p',msg,'empty'));const tr=element('tr');const td=element('td',msg,'empty');td.colSpan=5;tr.append(td);c.append(tr);return;
    }
    const max=Math.max(1,...stats.stages.map(s=>s.count));
    for(const stage of stats.stages){
      const line=element('div',undefined,'barline');const track=element('div',undefined,'bartrack');track.setAttribute('aria-hidden','true');
      const fill=element('div',undefined,'barfill');fill.style.width=(100*stage.count/max)+'%';track.append(fill);
      line.append(element('span',stage.label),element('strong',number.format(stage.count),'number'),track);f.append(line);
    }
    for(const channel of stats.channels){
      const tr=element('tr');tr.append(element('th',channel.label));tr.firstChild.scope='row';
      for(const value of [channel.views,channel.starts,channel.completes,channel.clicks])tr.append(element('td',number.format(value),'number'));
      c.append(tr);
    }
    $('filter-status').textContent='Строк в отчёте: '+number.format(stats.matched);
  }
  $('dataset').addEventListener('change',async ev=>{
    const token=++revision,file=ev.target.files[0]; if(!file)return;
    try{
      if(file.size>1048576)throw Error('Размер файла превышает 1 МБ.');
      const parsed=parse(JSON.parse(await file.text()));if(token!==revision)return;
      rows=parsed;resetFilter();status('Загружено строк: '+number.format(rows.length));render();
    }catch(e){if(token!==revision)return;rows=null;status(e instanceof SyntaxError?'Некорректный JSON.':e.message,true);render();}
  });
  $('clear').addEventListener('click',()=>{revision++;rows=null;$('dataset').value='';resetFilter();status('Данные не загружены.');render();});
  for(const id of ['from','to','source'])$(id).addEventListener('change',render);
  $('reset-filter').addEventListener('click',()=>{resetFilter();render();});
  $('template').addEventListener('click',()=>{
    const blob=new Blob([JSON.stringify({schema:1,rows:[]},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=element('a');a.href=url;a.download='ai-path-funnel-template.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  // This form is shown only when the page is served by the analytics service.
  if(location.pathname==='/owner.html' && !location.hostname.endsWith('.github.io')){
    fetch('/health',{cache:'no-store',credentials:'omit'}).then(r=>r.ok?r.json():null).then(info=>{
      if(info?.service!=='ai-path-analytics')return;
      $('live-panel').hidden=false;
    }).catch(()=>{});
  }
  $('live-form').addEventListener('submit',async ev=>{
    ev.preventDefault();const token=$('owner-token').value;$('owner-token').value='';
    const current=++revision;rows=null;render();status('Получение отчёта…');
    try{
      const response=await fetch('/api/report',{headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
      if(!response.ok)throw Error(response.status===401?'Неверный токен владельца.':'Не удалось получить отчёт.');
      const parsed=parse(await response.json());if(current!==revision)return;
      rows=parsed;resetFilter();status('Получен отчёт сервера: '+number.format(rows.length)+' строк.');render();
    }catch(e){if(current!==revision)return;rows=null;status(e.message,true);render();}
  });
  render();
})();
