import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('pre-match projections never leak into live or rescheduled games', () => {
  const html = readFileSync('public/index.html','utf8');
  const snapshot = JSON.parse(readFileSync('public/epl.json','utf8'));
  const api = new Function('data','Date', `
    const esc=String;
    ${html.slice(html.indexOf('function recordRate('),html.indexOf('function buildForecast('))}
    ${html.slice(html.indexOf('function buildForecast('),html.indexOf('return {picks,confidence:'))}
    return {lambda:[lh,la],hasForm};}
    ${html.slice(html.indexOf('let leagueData='),html.indexOf('async function enrich('))}
    ${html.slice(html.indexOf('function predictions('),html.indexOf('function detail('))}
    leagueData=data;
    return {pickList,leagueMarkets};
  `)(snapshot,class extends Date {static now(){return Date.parse(snapshot.created)}});
  assert.ok(Object.keys(snapshot.events).length);
  for(const [rawId,row] of Object.entries(snapshot.events)){
    const fixture={rawId,kind:'football',date:row.kick,home:{name:row.home},away:{name:row.away},prices:[]};
    const view=api.pickList(fixture);
    assert.equal(view.match(/Честный кэф\./g)?.length,2);
    assert.match(view,/Модель АПЛ/);
    assert.match(view,/outcomeBar/);
    for(const entry of [{...fixture,live:true,displayClock:'42'},{...fixture,kind:'hockey'},{...fixture,rawId:'other'}]){
      const basic=api.pickList(entry);
      assert.match(basic,/Вероятности/);
      assert.match(basic,/Базов/);
      assert.doesNotMatch(basic,/Модель АПЛ|NaN|Infinity|undefined/);
      assert.equal(basic.match(/Честный кэф\./g)?.length,2);
    }
    assert.match(view,/Обе забьют/);
    assert.doesNotMatch(view,/NaN|Infinity|undefined/);
    assert.equal(api.leagueMarkets({...fixture,live:true}),null);
    assert.equal(api.leagueMarkets({...fixture,date:snapshot.created}),null);
    assert.equal(api.leagueMarkets({...fixture,kind:'hockey'}),null);
    for(const market of Object.values(row.markets)){
      assert.ok(Math.abs(Object.values(market).reduce((a,b)=>a+b,0)-1)<1e-6);
    }
  }
});
