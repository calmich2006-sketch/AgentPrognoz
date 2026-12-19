import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const html=readFileSync('public/index.html','utf8');
const data=JSON.parse(readFileSync('public/epl.json','utf8'));
const api=new Function('data','Date',`
  const esc=String;
  ${html.slice(html.indexOf('function recordRate('),html.indexOf('const TEAM_RU='))}
  ${html.slice(html.indexOf('let leagueData='),html.indexOf('async function enrich('))}
  ${html.slice(html.indexOf('function prices('),html.indexOf('function detail('))}
  leagueData=data;
  return {prices,predictions,pickList,leagueMarkets,statMarkets,recordRate,setStats(value){statData=value}};
`)(data,class extends Date {static now(){return Date.parse(data.created)}});
const base={kind:'football',home:{name:'A'},away:{name:'B'},prices:[]};

function check(fixture){
  const view=api.pickList(fixture);
  assert.equal(view.match(/<section/g)?.length,2);
  assert.equal(view.match(/>(?:≈ )?\d+,\d\d<\/strong>/g)?.length,2);
  assert.doesNotMatch(view,/NaN|undefined|Infinity|<small|<details|%|<p>/);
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
  const picks=check({...base,prices});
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
