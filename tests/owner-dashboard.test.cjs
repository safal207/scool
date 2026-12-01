const test=require('node:test');
const assert=require('node:assert/strict');
const {parse,summarize,dateOK}=require('../owner-dashboard.js');
const row=(event,count,source='youtube',page='lesson',date='2026-12-01')=>({date,source,page,event,count});
const dataset=rows=>({schema:1,rows});
test('funnel totals and ratios use event counts, not people',()=>{
 const rows=parse(dataset([row('page_view',100),row('lesson_start',50),row('lesson_complete',25),row('page_view',20,'youtube','landing'),row('telegram_click',5,'youtube','landing')]));
 const s=summarize(rows);
 assert.equal(s.stages[0].count,100);assert.equal(s.lessonRatio,50);assert.equal(s.clickRatio,25);
 assert.equal(s.channels[0].clicks,5);
});
test('date and source filters are inclusive',()=>{
 const rows=parse(dataset([row('lesson_start',4),row('lesson_start',9,'telegram'),row('lesson_start',8,'youtube','lesson','2026-12-02')]));
 assert.equal(summarize(rows,{from:'2026-12-01',to:'2026-12-01',source:'youtube'}).stages[3].count,4);
 assert.equal(summarize(rows,{source:'telegram'}).stages[3].count,9);
 assert.throws(()=>summarize(rows,{from:'2026-12-02',to:'2026-12-01'}));
});
test('empty / zero denominator does not fabricate conversion',()=>{
 const s=summarize(parse(dataset([])));assert.equal(s.matched,0);assert.equal(s.lessonRatio,null);assert.equal(s.clickRatio,null);
 assert.equal(summarize(parse(dataset([row('lesson_start',1),row('lesson_complete',2)]))).lessonRatio,200);
});
test('rejects duplicate keys, invalid dates, unknown or personal fields, bad count and impossible page',()=>{
 const r=row('page_view',1);
 for(const rows of [[r,r],[{...r,date:'2026-02-30'}],[{...r,source:'unknown'}],[{...r,email:'private@example.com'}],[{...r,count:-1}],[{...r,count:1.5}],[{...r,count:1e12}],[row('telegram_click',1)]])assert.throws(()=>parse(dataset(rows)));
 assert.equal(dateOK('2024-02-29'),true);assert.equal(dateOK('2025-02-29'),false);
});
test('format is strict and empty template is valid',()=>{
 assert.deepEqual(parse(dataset([])),[]);
 for(const x of [null,[],{schema:2,rows:[]},{schema:1,rows:[],name:'user'}])assert.throws(()=>parse(x));
});
