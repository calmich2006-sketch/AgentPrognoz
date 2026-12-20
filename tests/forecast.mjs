import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const html=readFileSync('public/index.html','utf8');
const data=JSON.parse(readFileSync('public/epl.json','utf8'));
import {prepare} from '../tgcloud/lib/prepare.js';
import * as model from '../tgcloud/lib/forecast.js';
let stats=null;
const pickRows=new Function('esc',html.slice(html.indexOf('const voiceTime='),html.indexOf('const forecastKey='))+html.slice(html.indexOf('function pickRows('),html.indexOf('function pickList('))+';return pickRows')(String);
const forecast=e=>model.predictions(e,data,stats);
const api={...model, predictions:forecast,pickList:e=>pickRows(e,forecast(e)),
  leagueMarkets:e=>model.leagueMarkets(e,data),statMarkets:e=>model.statMarkets(e,stats),setStats:s=>stats=s};
const original=Date.now;
test.before(()=>{Date.now=()=>Date.parse(data.created)});
test.after(()=>{Date.now=original});
const base={kind:'football',home:{name:'A'},away:{name:'B'},prices:[]};

function check(fixture){
  const view=api.pickList(fixture);
  assert.equal(view.match(/<section/g)?.length,2);
  assert.equal(view.match(/>(?:≈ )?\d+,\d\d<\/strong>/g)?.length,2);
  assert.doesNotMatch(view,/NaN|undefined|Infinity|<details/);
  assert.equal(view.match(/class="reason"/g)?.length,2);
  assert.equal(view.match(/data-do="voice"/g)?.length,2);
  const [a,b]=api.predictions(fixture);
  assert.notEqual(a.family,b.family);
  assert.ok(a.probability>=b.probability);
  assert.ok([a,b].every(p=>p.dec>1&&Number.isFinite(p.dec)));
  const h=Number(fixture.home.score||0),g=Number(fixture.away.score||0);
  let compatible=false;
  for(let i=h;i<h+18;i++)for(let j=g;j<g+18;j++)if((!a.test||a.test(i,j))&&(!b.test||b.test(i,j)))compatible=true;
  assert.ok(compatible);
  return [a,b];
}
test('exactly two compact prices, without pre-match data during play',()=>{
  assert.ok(Object.keys(data.events).length);
  for(const [rawId,row] of Object.entries(data.events)){
    const fixture={...base,rawId,date:row.kick};
    assert.ok(api.leagueMarkets(fixture));
    assert.ok(check(fixture).every(p=>p.estimated&&p.dec>1.5));
    for(const entry of [{...fixture,live:true,displayClock:'42'},{...fixture,kind:'hockey'},{...fixture,date:data.created}]){
      assert.equal(api.leagueMarkets(entry),null);
      check(entry);
    }
  }
});
test('best decimal quote, no duplicates, no stale or suspended prices',()=>{
  const row={provider:{name:'Test'},moneyline:{home:{current:{odds:'-125'}},away:{current:{odds:'+450'}}},total:{under:{current:{line:'u2.5',odds:'-110'}}}};
  const prices=api.prices({odds:[row,{...row,suspended:true}]},base);
  assert.deepEqual(prices.map(q=>q.dec),[1.8,5.5,1.91]);
  assert.equal(api.prices({odds:[row]},{...base,live:true}).length,0);
  assert.equal(api.prices({odds:[row]},{...base,kind:'hockey'}).length,0);
  prices.push({...prices[0],book:'Second',dec:2.05});
  prices.push({...prices[2],book:'Second',dec:1.98});
  const picks=check({...base,prices,rates:[.5,.5]});
  assert.ok(picks.some(p=>!p.estimated&&p.dec===1.98));
  // A published price should not force the less likely home win.
  assert.ok(picks.every(p=>p.probability>=.5&&p.dec!==2.05));
});
test('late live scores and missing prices',()=>{
  for(const [kind,displayClock,period] of [['football','89',2],['hockey','00:14',3]]){
    for(const [h,g] of [[0,0],[1,1],[4,2],[0,6]]){
      const picks=check({kind,live:true,displayClock,period,home:{name:'A',score:h},away:{name:'B',score:g}});
      assert.ok(picks.every(p=>p.estimated));
    }
  }
});
test('pre-match statistics compete by probability, market and venue',()=>{
  const now=Date.parse(data.created),date=new Date(now+86400000).toISOString();
  const game={...base,home:{id:'1',name:'A'},away:{id:'2',name:'B'},date,competitionId:'700'};
  const row=(line,delta)=>({through:data.created,lines:[line],base:[0],teams:{1:[delta,0],2:[0,0]}});
  const markets={corners:row(9.5,.65),yellow:row(4.5,-.60),sot:row(8.5,.01)};
  const feed={created:data.created,leagues:{700:{slug:'eng.1',markets}}};
  api.setStats(feed);
  try{
    const picks=check(game);
    assert.deepEqual(picks.map(p=>p.label),['Угловые · больше 9,5','Жёлтые карточки · меньше 4,5']);
    assert.ok(picks.every(p=>p.estimated&&p.dec>1.5));
    assert.deepEqual(api.statMarkets({...game,competitionId:null,id:'soccer/eng.1:42'}),api.statMarkets(game));
    for(const override of [{kind:'hockey'},{snapshot:true},{live:true},{date:data.created},{competitionId:'740'},
       {home:game.away,away:game.home},{home:{id:'missing'}}]){
      assert.deepEqual(api.statMarkets({...game,...override}),[]);
    }
    markets.corners.through=new Date(now-11*86400000).toISOString();
    assert.deepEqual(api.statMarkets(game).map(p=>p.family),['yellow']);
    feed.created=new Date(now-37*3600000).toISOString();
    markets.yellow.through=feed.created;
    assert.deepEqual(api.statMarkets(game),[]);
  }finally{api.setStats(null)}
});
test('daily snapshot has usable monotone lines and team effects',()=>{
  const stats=JSON.parse(readFileSync('public/stats.json','utf8'));
  assert.ok(Object.keys(stats.leagues).length);
  for(const league of Object.values(stats.leagues)){
    for(const row of Object.values(league.markets)){
      assert.equal(row.base.length,row.lines.length);
      assert.ok(row.base.every((v,i)=>Number.isFinite(v)&&(!i||v<=row.base[i-1])));
      assert.ok(Object.values(row.teams).every(t=>t.length===2&&t.every(Number.isFinite)));
    }
  }
  assert.equal(api.recordRate('4-2-4',true),.5);
  assert.equal(api.recordRate('4-2-4',false),.6);
});
test('a change in recent scoring can flip the direction of the same line',()=>{
  const low=check({...base,rates:[.5,.5],prices:[{key:'under',line:2.5,dec:1.75,book:'Test'}]});
  const high=check({...base,rates:[2.1,2.1]});
  assert.ok(low.some(p=>p.label==='Тотал меньше 2,5'));
  assert.ok(high.some(p=>p.label==='Тотал больше 2,5'));
  assert.doesNotMatch(html,/function predictions\(|function statMarkets\(|\.\/stats\.json/);
});
test('server uses the requested active event, validates scores and supports a scoreboard fallback',async()=>{
  const source=readFileSync('tgcloud/lib/match.js','utf8').replace(/^import .*;/gm,'').replaceAll('export ','');
  const match=new Function('fetch','prepare','epl','stats',source+';return {makeForecast,fromSummary}');
  const date=new Date(Date.now()+3600000).toISOString();
  const comp={id:'42',date,status:{type:{state:'pre'}},competitors:['home','away'].map((homeAway,i)=>({homeAway,team:{id:String(i+1)}}))};
  const header={id:'42',competitions:[comp]};
  const fetch=async url=>({ok:url.includes('scoreboard'),json:async()=>({events:[header]})});
  const m=match(fetch,prepare,null,null);
  assert.equal((await m.makeForecast('football','42',date)).picks.length,2);
  assert.equal(m.fromSummary({header},'football','43',Date.now()),null);
  comp.status.type.state='in';
  assert.equal(m.fromSummary({header},'football','42',Date.now()),null);
  comp.status.displayClock='66';
  comp.competitors.forEach(t=>t.score='1');
  assert.equal(m.fromSummary({header},'football','42',Date.now()),null);
  comp.status.type.completed=true;
  assert.equal(m.fromSummary({header},'football','42',Date.now()),null);
});

test('venue examples count each side separately and narration omits prices',()=>{
 const game={...base,home:{id:'1',name:'A'},away:{id:'2',name:'B'},date:new Date(Date.now()+3600000).toISOString(),competitionId:'7'};
 const row={through:data.created,lines:[9.5],base:[0],teams:{1:[.65,0],2:[0,0]},recent:{1:[[10,9,15,11,4],[]],2:[[],[12,11,5]]}};
 const picks=model.predictions(game,null,{created:data.created,leagues:{7:{markets:{corners:row}}}});
 const text=picks.find(p=>p.family==='corners').reason;
 assert.match(text,/3 из 5/);
 assert.match(text,/2 из 3/);
 assert.doesNotMatch(text,/%/);
 assert.doesNotMatch(text,/коэффициент/i);
 const html=api.pickList(game);
 assert.doesNotMatch(html.match(/data-speech="[^"]+"/g).join(' '),/%|коэффициент/i);
});

test('express separates return from net and rejects invalid stakes and prices',()=>{
 const calc=new Function(html.slice(html.indexOf('function payout('),html.indexOf('const expressGames='))+';return payout')();
 const picks=[{dec:1.6},{dec:2,estimated:true}];
 assert.deepEqual(calc('100,50',picks),{value:321.6,odds:3.2,estimated:true,net:321.6-100.5});
 for(const invalid of ['0','-1','','1e6','0.005','NaN'])assert.equal(calc(invalid,picks),null);
 assert.equal(calc('50',[picks[0]]),null);
 assert.equal(calc('50',[picks[0],{dec:NaN}]),null);
});

test('multi-book consensus is independent of source order and resists a single outlier',()=>{
 const lines=[[2,3.4,3.85],[2.1,3.2,3.8],[5.1,3.5,1.8]];
 const prices=lines.flatMap((row,book)=>row.map((dec,i)=>({book,dec,line:null,key:['home','draw','away'][i]})));
 const forward=api.predictions({...base,prices});
 const reverse=api.predictions({...base,prices:prices.slice().reverse()});
 assert.deepEqual(forward.map(p=>[p.key,p.probability]),reverse.map(p=>[p.key,p.probability]));
 assert.ok(forward.every(p=>!p.reason.includes('%')));
});

test('league attack adjusts for the opposing defence and skips future samples',()=>{
 const clock=Date.now(),date=new Date(clock+86400000).toISOString();
 const e={...base,home:{id:1},away:{id:2},competitionId:7,date};
 const attack={base:[.2,.1],through:new Date(clock-86400000).toISOString(),teams:{1:[.2,0,.1,0,20],2:[0,.2,0,0,20]}};
 const info={created:new Date(clock).toISOString(),leagues:{7:{attack}}};
 const [h,a]=model.adjustedRates(e,info).rates;
 assert.ok(h>a);
 attack.teams[2][1]=-.2;
 assert.ok(model.adjustedRates(e,info).rates[0]<h);
 attack.through=date;
 assert.equal(model.adjustedRates(e,info),null);
});
