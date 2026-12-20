import {test} from 'node:test';
import assert from 'node:assert/strict';
import {outcome,legacyPick} from '../tgcloud/lib/results.js';
const goals={key:'home',family:'result'};
const card={family:'yellow',line:3.5,direction:1};
const report={home:'1',away:'2',picks:[goals,card]};
const game={status:{type:{completed:true,state:'post'},period:2},competitors:[
  {homeAway:'home',id:'1',score:'0'},{homeAway:'away',id:'2',score:'1'}
]};
test('any win is green, two losses red, unresolved markets neutral',()=>{
  assert.equal(outcome(report,'football',game),null);
  const cards=n=>game.competitors.map(t=>({team:{id:t.id},statistics:[{name:'yellowCards',displayValue:String(n)}]}));
  assert.equal(outcome(report,'football',game,cards(1)),0);
  assert.equal(outcome(report,'football',game,cards(2)),1);
  assert.equal(outcome({...report,picks:[{...goals,key:'X2'},card]},'football',game),1);
  assert.equal(outcome(report,'football',{...game,status:{type:{state:'in'}}}),null);
});
test('NHL excludes overtime and shootout goals',()=>{
 const g=structuredClone(game);
 g.status.period=4;
 for(const t of g.competitors)t.linescores=[1,2,3].map(period=>({period,value:0}));
 assert.equal(outcome({...report,picks:[goals,{...goals,key:'draw'}]},'hockey',g),1);
});
test('previously stored labels can be evaluated without recreating a pre-match prediction',()=>{
 const old=label=>legacyPick({label,dec:1.75});
 assert.equal(old('Жёлтые карточки · больше 3,5').family,'yellow');
 assert.equal(old('Фора · {home} (-1,5)').line,-1.5);
 assert.equal(old('{home} · ИТ меньше 2,5').direction,-1);
 assert.equal(old('Ничья').key,'draw');
 assert.equal(old('Неподдерживаемый рынок'),null);
});

import {readFileSync} from 'node:fs';
import {regulation,confirmedResult} from '../tgcloud/lib/results.js';
import {buildRecap,replay} from '../scripts/recap.mjs';

test('recover regulation goals from verified timelines and ignore shootouts',()=>{
 const c=structuredClone(game);
 c.status.period=5;
 c.details=[{scoringPlay:true,team:{id:'2'},clock:{displayValue:"90'+2'"}},
   {scoringPlay:true,team:{id:'1'},clock:{displayValue:"91'"},shootout:true}];
 assert.deepEqual(regulation('football',c),[0,1]);
 c.details[0].clock.displayValue="101'";
 assert.deepEqual(regulation('football',c),[0,0]);
 c.competitors[1].score='2';
 assert.equal(regulation('football',c),null);
});

test('confirmed scores grade the original report with matching identities only',()=>{
 const row={key:'football:4',kick:10,report:JSON.stringify(report)};
 assert.equal(confirmedResult(row,[10,['1','2'],[1,0]]),1);
 assert.equal(confirmedResult(row,[10,['1','2'],[0,1],[[1,4,0],[1,8,2]]]),0);
 assert.equal(confirmedResult(row,[10,['1','2'],[0,1]]),null);
 assert.equal(confirmedResult(row,[10,['2','1'],[1,0]]),null);
 assert.equal(confirmedResult(row,[11,['1','2'],[1,0]]),null);
});

test('historical replay excludes current and future information and live matches',()=>{
 const now=Date.now(),kick=now-10800000;
 const args={id:'4242',kind:'football',kick,ids:['1','2']};
 const history=new Map([['football:1',[{id:'0',gf:3,ga:0,kick:kick-86400000}]]]);
 const first=replay(args,history);
 history.get('football:1').push({id:'later',gf:0,ga:5,kick:kick+86400000});
 const second=replay({...args,score:[7,0],odds:[1.6],form:'WWWWW'},history);
 assert.deepEqual(second.picks.map(p=>p.label),first.picks.map(p=>p.label));
 assert.deepEqual(second.samples,[1,0]);
 const final={id:'4242',date:new Date(kick).toISOString(),competitions:[game]};
 const live=structuredClone(final);
 live.id='4243';live.competitions[0].status.type={state:'in'};
 const rows=buildRecap([['football',[live,final,final]]],now);
 assert.equal(rows.length,1);
 assert.equal(rows[0].key,'football:4242');
 assert.equal(rows[0].labels.length,2);
});

test('unpaid matches use the same archive with separate historical counts',()=>{
 const html=readFileSync('public/index.html','utf8');
 new Function(html.split('<script>').at(-1).split('</script>')[0]);
 const e={date:'2026-12-19T13:00Z',completed:true,day:'20261219',home:{id:'1'},away:{id:'2'}};
 const weekly=['a','b','c','d','e'].map(key=>({...e,key,live:key==='e'}));
 const body=html.slice(html.indexOf('const settled=new Map()'),html.indexOf('const inProgress='));
 const api=new Function('weekly','forecastKey',body+';return {settled,historical,dayStats,resultKey,resultOf}')(weekly,e=>e.key);
 for(const game of weekly)api.historical.set(api.resultKey(game),{ids:['1','2'],verdict:1});
 api.settled.set(api.resultKey(weekly[0]),0);
 api.settled.set(api.resultKey(weekly[1]),1);
 api.settled.set(api.resultKey(weekly[2]),null);
 const stats=api.dayStats(e.day);
 assert.deepEqual(stats.real,{count:2,wins:1,percent:'50%'});
 assert.equal(stats.retro.count,1);
 assert.equal(stats.pending,1);
 assert.equal(stats.total,4);
 assert.equal(api.resultOf(weekly[4]),undefined);
});

test('ESPN collection uses a single date per request for NHL and extra leagues',async()=>{
 const {collectRecap}=await import('../scripts/recap.mjs');
 const original=globalThis.fetch,requests=[];
 try{
  globalThis.fetch=async url=>{
    requests.push(new URL(url));
    return {ok:true,json:async()=>({events:[]})};
  };
  await collectRecap(['eng.1'],Date.parse('2026-12-20T08:00:00Z'));
  assert.ok(requests.every(u=>/^\d{8}$/.test(u.searchParams.get('dates'))));
  assert.equal(requests.filter(u=>u.pathname.includes('/hockey/nhl/')).length,33);
  assert.equal(requests.filter(u=>u.pathname.includes('/soccer/eng.1/')).length,4);
 }finally{globalThis.fetch=original}
});
