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
