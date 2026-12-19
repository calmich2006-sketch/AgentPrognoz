import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

// Execute the endpoint's real SQL in SQLite with a minimal SDK adapter.
const sqlite = new DatabaseSync(':memory:');
const db = Object.fromEntries(['run','get','all'].map(method =>
  [method,(sql,args)=>sqlite.prepare(sql)[method](args)]));
const schema = readFileSync('tgcloud/schema.js','utf8');
for (const [,name,body] of schema.matchAll(/table\('(\w+)', \{([^}]+)\}/g)) {
  const columns = [...body.matchAll(/(integer|text)\('(\w+)'\)(.*)/g)].map(([,type,key,options]) =>
    key+' '+type+(options.includes('primaryKey')?' PRIMARY KEY':options.includes('notNull')?' NOT NULL':''));
  sqlite.exec('CREATE TABLE '+name+'('+columns.join(',')+')');
}
const source = readFileSync('tgcloud/endpoints/getProfile.js','utf8');
const clock = {now:()=>Date.now(), parse:Date.parse};
const endpoint = new Function('db','EndpointError','Date',source.replace(/^import .*;/,'').replace('export default','return'))(db,Error,
  class extends Date {static now(){return clock.now()}});
const call = (id,input={})=>endpoint(input,{initData:{user:{id,first_name:'Test'}}});
const a=7000000000001,b=7000000000002;

test('verified identity, separate settings and favorites, fresh device', async()=>{
  assert.deepEqual(await endpoint({id:a},{}),{authenticated:false});
  assert.equal((await call(a,{id:b})).user.id,a);
  await call(b);
  await call(a,{action:'theme',theme:'light'});
  const filters={kind:'football',country:'',league:'',status:'live',sort:'league'};
  await call(a,{action:'filters',filters});
  const item={id:'1',name:'Клуб'};
  await call(a,{action:'favorite',category:'team',enabled:true,item});
  const match={id:'soccer/eng.1:42',rawId:'42',kind:'football',league:'АПЛ',home:item,away:item,date:'2026-12-19'};
  await call(a,{action:'favorite',category:'match',enabled:true,item:match});
  await call(b,{action:'clear',owner:a});
  const restored=await call(a), other=await call(b);
  assert.equal(restored.theme,'light');
  assert.deepEqual(restored.filters,filters);
  assert.equal(restored.saved.length,1);
  assert.equal(restored.teams.length,1);
  assert.equal(other.theme,'dark');
  assert.equal(other.saved.length+other.teams.length,0);
  assert.equal((await call(a,{action:'clear'})).teams.length,1);
});

test('one settlement per game, win, loss, sudden death, separate history',async()=>{
  const game=randomUUID(), start={action:'start',game,team:0,rival:2};
  const shots=[[true,true,true],[false,false,false]];
  const finish={action:'finish',game,shots,balance:999};
  await call(a,start);
  await assert.rejects(call(a,finish));
  clock.now=()=>Date.now()+30000;
  await assert.rejects(call(b,finish));
  await assert.rejects(call(a,{...finish,shots:[[true],[false]]}));
  await call(a,finish);
  await call(a,{...finish,shots:shots.slice().reverse()});
  assert.equal((await call(a)).stats.balance,5);
  assert.equal((await call(b,{action:'history',offset:0})).history.length,0);
  clock.now=()=>Date.now();
  const second=randomUUID();
  await call(a,{...start,game:second});
  clock.now=()=>Date.now()+40000;
  const result=await call(a,{...finish,game:second,shots:[Array(6).fill(false),[false,false,false,false,false,true]]});
  assert.deepEqual({...result.stats},{balance:-5,played:2,wins:1,goals:3});
  assert.equal(result.history.length,2);
  assert.equal((await call(b)).stats.balance,0);
});
