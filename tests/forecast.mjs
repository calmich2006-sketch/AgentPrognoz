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
  return {prices,predictions,pickList,leagueMarkets};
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
  for(let i=h;i<h+18;i++)for(let j=g;j<g+18;j++)if(a.test(i,j)&&b.test(i,j))compatible=true;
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
  const picks=check({...base,prices});
  assert.deepEqual(picks.map(p=>p.dec).sort(),[1.91,2.05]);
  assert.ok(picks.every(p=>!p.estimated));
});
test('late live scores and missing prices',()=>{
  for(const [kind,displayClock,period] of [['football','89',2],['hockey','00:14',3]]){
    for(const [h,g] of [[0,0],[1,1],[4,2],[0,6]]){
      const picks=check({kind,live:true,displayClock,period,home:{name:'A',score:h},away:{name:'B',score:g}});
      assert.ok(picks.every(p=>p.estimated));
    }
  }
});
