import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

// Execute the endpoint's real SQL in SQLite with a minimal SDK adapter.
const sqlite = new DatabaseSync(':memory:');
const db = Object.fromEntries(['run','get','all'].map(method =>
  [method,(sql,args)=>sqlite.prepare(sql)[method](args)]));
db.run = (sql,args) => ({rowsAffected:sqlite.prepare(sql).run(args).changes});
const schema = readFileSync('tgcloud/schema.js','utf8');
for (const [,name,body] of schema.matchAll(/table\('(\w+)', \{([^}]+)\}/g)) {
  const columns = [...body.matchAll(/(integer|text)\('(\w+)'\)(.*)/g)].map(([,type,key,options]) =>
    key+' '+type+(options.includes('primaryKey')?' PRIMARY KEY':options.includes('notNull')?' NOT NULL':'')+(options.includes('unique')?' UNIQUE':''));
  sqlite.exec('CREATE TABLE '+name+'('+columns.join(',')+')');
}
const source = readFileSync('tgcloud/endpoints/getProfile.js','utf8');
const epoch=Date.parse('2026-12-19T12:00:00Z');
const clock = {now:()=>epoch};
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
  clock.now=()=>epoch+30000;
  await assert.rejects(call(b,finish));
  await assert.rejects(call(a,{...finish,shots:[[true],[false]]}));
  await call(a,finish);
  await call(a,{...finish,shots:shots.slice().reverse()});
  assert.equal((await call(a)).stats.balance,15);
  assert.equal((await call(b,{action:'history',offset:0})).history.length,0);
  clock.now=()=>epoch;
  const second=randomUUID();
  await call(a,{...start,game:second});
  clock.now=()=>epoch+40000;
  const result=await call(a,{...finish,game:second,shots:[Array(6).fill(false),[false,false,false,false,false,true]]});
  assert.deepEqual({...result.stats},{balance:5,played:2,wins:1,goals:3});
  assert.equal(result.history.length,2);
  assert.equal((await call(b)).stats.balance,10);
});

test('two devices, permanent unique colors, Moscow midnight and no catch-up',async()=>{
  const id=101;
  clock.now=()=>Date.parse('2026-12-19T20:59:59Z');
  const opens=await Promise.all(Array.from({length:10},()=>call(id)));
  assert.equal(opens.reduce((n,x)=>n+x.awarded,0),10);
  const {color}=opens[0];
  assert.match(color,/^#[0-9A-F]{6}$/);
  assert.ok(opens.every(x=>x.color===color && x.stats.balance===10 && !x.stats.played));
  const other=await call(102,{color,owner:id,day:0,points:10000});
  assert.notEqual(other.color,color);
  assert.equal(other.stats.balance,10);
  assert.throws(()=>sqlite.prepare('UPDATE rewards SET color=? WHERE owner=102').run(color),/UNIQUE/);
  const update=await call(id,{action:'theme',theme:'light',color:other.color});
  assert.equal(update.color,color);
  assert.equal(update.awarded,0);
  clock.now=()=>Date.parse('2026-12-19T21:00:00Z');
  const next=await call(id);
  assert.equal(next.stats.balance,20);
  assert.equal(next.awarded,10);
  assert.equal(next.color,color);
  clock.now=()=>epoch;
  assert.equal((await call(id)).awarded,0);
  clock.now=()=>epoch+7*86400000;
  assert.equal((await call(id)).stats.balance,30);
});
