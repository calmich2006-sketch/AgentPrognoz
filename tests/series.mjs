import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seriesReport,seriesVerdict} from '../tgcloud/lib/series.js';
import {publicCalendar} from '../tgcloud/lib/esports.js';
import {eventRow} from '../scripts/startup.mjs';
const now=Date.now();
const event={kind:'esports',discipline:'cs2',detail:'BO3',date:new Date(now+7200000).toISOString(),
 home:{id:'ct13',name:'A',record:[9,5]},away:{id:'ct22',name:'B',record:[5,9]},state:'pre',prices:[[1.6,2.4]]};
test('CS2 and Dota 2 offer two distinct map markets with valid prices',()=>{
 for(const discipline of ['cs2','dota2'])for(const detail of ['BO3','BO5']){
  for(const prices of [[],[[1.6,2.3]],[[4,1.22]]]){
    const e={...event,discipline,detail,prices};
    const report=seriesReport(e,now),[a,b]=report.picks;
    assert.equal(a.family,'result');assert.equal(b.family,'total');
    assert.ok(report.picks.every(p=>p.dec>1&&p.reason&&!p.reason.includes('%')));
    assert.equal(a.key,prices[0]?.[0]===4?'away':'home');
    const limit=detail==='BO3'?2:3;
    for(const first of [true,false])for(let n=0;n<limit;n++){
      const home=first?limit:n,away=first?n:limit;
      const result={...e,completed:true,home:{...e.home,score:String(home)},away:{...e.away,score:String(away)}};
      assert.equal(seriesVerdict(report,result),Number(first===(a.key==='home')||b.direction*(home+away-b.line)>0));
      assert.equal(seriesVerdict(report,{...result,home:{...result.home,id:'ct999'}}),null);
    }
    assert.equal(seriesVerdict(report,{...e,completed:true}),null);
  }
 }
});
test('no offers for incomplete pair, BO1, sparse history without quotes, or after kickoff',()=>{
 for(const patch of [{home:{}},{state:'in'},{live:true},{detail:'BO1'},{completed:true},{prices:[],away:{id:'cc'}}])
    assert.equal(seriesReport({...event,...patch},now),null);
 assert.equal(seriesReport(event,Date.parse(event.date)),null);
 const [row]=publicCalendar({rows:[event]}).rows;
 assert.ok(!row.prices&&!row.home.record);
});
test('build snapshot excludes unknown participants and private markets',()=>{
 const raw={id:'111',date:event.date,competitions:[{odds:[1,2],status:{type:{state:'pre'}},
  competitors:['home','away'].map((homeAway,i)=>({homeAway,team:{id:String(i+1),name:homeAway}}))}]};
 const e=eventRow(raw,'soccer/eng.1','20261220');
 assert.equal(e.kind,'football');assert.ok(!e.odds);
 raw.competitions[0].competitors[1].team.name='TBD';
 assert.equal(eventRow(raw,'soccer/all','20261220'),undefined);
});

import {seal} from '../scripts/seal.mjs';
test('private standby uses only future events and the actual time of capture',()=>{
 const kick=now+7200000;
 const header={id:'111',competitions:[{id:'111',date:event.date,status:{type:{state:'pre'}},
  competitors:['home','away'].map((homeAway,i)=>({homeAway,team:{id:String(i+1)}}))}]};
 const rows=clock=>seal(new Map([['football:111',header]]),{rows:[]},[{rows:[{...event,rawId:'32'}]}],{},clock);
 assert.equal(rows(()=>kick).length,0);
 const saved=rows(()=>now);
 assert.equal(saved.length,2);
 assert.ok(saved.every(r=>r.made===now&&r.report.kick===kick&&r.report.picks.length===2));
 header.competitions[0].status.type.state='post';
 assert.equal(rows(()=>now).length,1);
});
