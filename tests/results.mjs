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
import {collectFinals} from '../scripts/recap.mjs';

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

test('final data contains no retrospective predictions',()=>{
 const now=Date.now();
 const final={id:'4242',date:new Date(now-10800000).toISOString(),competitions:[game]};
 const live=structuredClone(final);
 live.id='4243';live.competitions[0].status.type={state:'in'};
 const rows=collectFinals([['football',[live,final,final]]],now);
 assert.deepEqual(Object.keys(rows),['football:4242']);
 assert.deepEqual(rows['football:4242'][2],[0,1]);
 assert.ok(!JSON.stringify(rows).includes('picks'));
});

test('the daily tally follows card colours, with one vote per game independent of ownership',()=>{
 const html=readFileSync('public/index.html','utf8');
 new Function(html.split('<script>').at(-1).split('</script>')[0]);
 const body=html.slice(html.indexOf('const settled=new Map()'),html.indexOf('const inProgress='));
 const {settled,resultOf,dayStats,resultKey}=new Function('forecastKey','localDateKey',body+';return {settled,resultOf,dayStats,resultKey}')(
   e=>e.kind+':'+e.rawId,t=>new Date(t).toISOString().slice(0,10));
 const cards=n=>game.competitors.map(t=>({team:{id:t.id},statistics:[{name:'yellowCards',displayValue:String(n)}]}));
 const win={...goals,key:'away'};
 const checks=[[goals,card,2,1],[win,card,1,1],[win,card,2,1],[goals,card,1,0],[goals,card,null,null]];
 for(const [i,[one,two,n,expected]] of checks.entries()){
   const e={kind:'football',rawId:i,date:'2026-12-19T12:00Z',completed:true};
   const v=outcome({...report,picks:[one,two]},'football',game,n===null?[]:cards(n));
   settled.set(resultKey(e),v);settled.set(resultKey(e),v);
   assert.equal(resultOf(e),expected);
   assert.equal(resultOf({...e,live:true}),undefined);
 }
 settled.set('hockey:99@'+Date.parse('2026-12-18T18:00Z'),1);
 assert.deepEqual(dayStats('2026-12-19'),{wins:3,count:4,pending:1,percent:'75%'});
 assert.equal(dayStats('2026-12-20').percent,'—');
 assert.equal(dayStats('2026-12-18').percent,'100%');
});

import {schedule,khlHeader} from '../tgcloud/lib/khl.js';
test('KHL uses regulation periods, provider identity and no upcoming scores in form',()=>{
 const now=Date.now(),event={khl_id:902376,game_state_key:'finished',start_at:now-7200000,
  team_a:{khl_id:7,name:'Спартак'},team_b:{khl_id:8,name:'СКА'},score:'3:2',
  scores:{first_period:'0:2',second_period:'1:0',third_period:'1:0',overtime:'1:0'}};
 const header=khlHeader(event);
 assert.equal(header.id,'98902376');
 assert.deepEqual(regulation('hockey',header.competitions[0]),[2,2]);
 const games=[0,1,2].map(n=>({event:{...event,start_at:event.start_at-86400000*n,khl_id:902376+n}}));
 games.push({event:{...event,khl_id:902379,start_at:now+3600000,game_state_key:'not_yet_started'}});
 const next=schedule([[12,games]],now).rows.at(-1);
 assert.deepEqual(next.rates,[2,2]);
 assert.equal(next.competitions[0].status.type.state,'pre');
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
  assert.equal(requests.filter(u=>u.pathname.includes('/hockey/nhl/')).length,4);
  assert.equal(requests.filter(u=>u.pathname.includes('/soccer/eng.1/')).length,4);
 }finally{globalThis.fetch=original}
});

import {grade} from '../tgcloud/lib/recap.js';
import {completeStats} from '../scripts/recap.mjs';
test('corrected time requires a genuine pair before both starts, never a later forecast',()=>{
 const kick=Date.now()-4000000;
 const row={kick,made:kick-10000,report:JSON.stringify({...report,kick})};
 assert.equal(grade(row,kick-20000,()=>1),null);
 assert.equal(grade(row,kick+4*3600000,()=>1),null);
 assert.equal(grade(row,kick+300000,r=>outcome(r,'football',{...game,competitors:game.competitors.slice(1)})),null);
});
test('summary supplements missing yellow cards by team id, preserving zero and existing counts',()=>{
 const final=[1000,['1','2'],[0,0],[[0,5,null],[7,3,null]]];
 const summary={header:{id:'10',competitions:[{date:new Date(1000).toISOString(),
  status:{type:{completed:true,state:'post',name:'STATUS_FULL_TIME'}}}]},
  boxscore:{teams:['2','1'].map(id=>({team:{id},statistics:[{name:'yellowCards',displayValue:id},{name:'wonCorners',value:8}]}))}};
 assert.equal(completeStats(final,'wrong',summary),false);
 assert.equal(completeStats(final,'10',summary),true);
 assert.deepEqual(final[3],[[0,5,1],[7,3,2]]);
});
