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
const makeForecast=async (kind,id)=>id==='999'?null:{picks:[{label:'A',reason:'a',dec:1.75},{label:'B',reason:'b',dec:1.83}],live:false,kick:epoch+86400000};
const records=readFileSync('tgcloud/lib/records.js','utf8').replace(/^import .*;/gm,'').replace('export ','');
const TestDate=class extends Date {static now(){return clock.now()}};
const publish=new Function('db','Date',records+';return publish')(db,TestDate);
const endpoint = new Function('cache','db','EndpointError','makeForecast','publish','Date',source.replace(/^import .*;/gm,'').replace('export default','return'))({get:async()=>null},db,Error,makeForecast,publish,TestDate);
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
  assert.equal((await call(a)).stats.balance,115);
  assert.equal((await call(b,{action:'history',offset:0})).history.length,0);
  clock.now=()=>epoch;
  const second=randomUUID();
  await call(a,{...start,game:second});
  clock.now=()=>epoch+40000;
  const result=await call(a,{...finish,game:second,shots:[Array(6).fill(false),[false,false,false,false,false,true]]});
  assert.deepEqual({...result.stats},{balance:105,played:2,wins:1,goals:3});
  assert.equal(result.history.length,2);
  assert.equal((await call(b)).stats.balance,110);
});

test('two devices, permanent unique colors, Moscow midnight and no catch-up',async()=>{
  const id=101;
  clock.now=()=>Date.parse('2026-12-19T20:59:59Z');
  const opens=await Promise.all(Array.from({length:10},()=>call(id)));
  assert.equal(opens.reduce((n,x)=>n+x.awarded,0),10);
  const {color}=opens[0];
  assert.match(color,/^#[0-9A-F]{6}$/);
  assert.ok(opens.every(x=>x.color===color && x.stats.balance===110 && !x.stats.played));
  const other=await call(102,{color,owner:id,day:0,points:10000});
  assert.notEqual(other.color,color);
  assert.equal(other.stats.balance,110);
  assert.throws(()=>sqlite.prepare('UPDATE rewards SET color=? WHERE owner=102').run(color),/UNIQUE/);
  const update=await call(id,{action:'theme',theme:'light',color:other.color});
  assert.equal(update.color,color);
  assert.equal(update.awarded,0);
  clock.now=()=>Date.parse('2026-12-19T21:00:00Z');
  const next=await call(id);
  assert.equal(next.stats.balance,120);
  assert.equal(next.awarded,10);
  assert.equal(next.color,color);
  clock.now=()=>epoch;
  assert.equal((await call(id)).awarded,0);
  clock.now=()=>epoch+7*86400000;
  assert.equal((await call(id)).stats.balance,130);
});

test('one purchase per owner and event, including concurrent taps and retries',async()=>{
  clock.now=()=>epoch;
  const [u,v]=[917,918];
  const args={action:'forecast',kind:'football',rawId:'567',cost:0,balance:9999,owner:v};
  assert.equal((await call(u)).stats.balance,110);
  await call(v);
  const locked=await call(u,args);
  assert.equal(locked.status,'locked');
  assert.equal(locked.report,undefined);
  assert.equal(locked.balance,110);
  const open=await Promise.all(Array.from({length:8},()=>call(u,{...args,buy:true})));
  assert.equal(open.reduce((n,x)=>n+x.paid,0),50);
  assert.ok(open.every(x=>x.report.picks.length===2&&x.balance===60));
  assert.equal((await call(u,args)).status,'open');
  assert.equal((await call(v,args)).status,'locked');
  assert.equal((await call(v)).stats.balance,110);
  assert.equal((await call(u,{...args,rawId:'999',buy:true})).status,'unavailable');
  assert.equal((await call(u)).stats.balance,60);
  const more=await Promise.all(['568','569','570'].map(rawId=>call(u,{...args,rawId,buy:true})));
  assert.equal(more.filter(r=>r.status==='insufficient'&&!r.report).length,2);
  assert.equal((await call(u)).stats.balance,10);
  const retry=await call(u,{...args,buy:true});
  assert.equal(retry.paid,0);
  assert.equal(retry.status,'open');
  await assert.rejects(call(u,{...args,rawId:'-1'}));
  await assert.rejects(call(v,{...args,buy:'false'}));
  assert.equal((await endpoint({...args,buy:true},{})).authenticated,false);
  clock.now=()=>epoch+86400000;
  assert.equal((await call(u)).stats.balance,20);
  assert.equal((await call(u,args)).status,'unavailable');
  clock.now=()=>epoch;
});
test('demo credits, day passes, automatic favorites and live cutoff',async()=>{
  const uid=10004;
  const demo={action:'demo',request:randomUUID(),amount:200};
  const day={action:'day',day:'20261220',start:Date.parse('2026-12-19T21:00Z'),end:Date.parse('2026-12-20T21:00Z')};
  const pick={action:'forecast',kind:'football',rawId:'8199',date:'2026-12-20T12:00Z'};
  await call(uid);
  assert.equal((await call(uid,day)).status,'insufficient');
  await assert.rejects(call(uid,{...demo,amount:1500}));
  const credits=await Promise.all([call(uid,demo),call(uid,demo)]);
  assert.equal(credits.reduce((s,r)=>s+r.change,0),200);
  const receipts=await Promise.all([call(uid,day),call(uid,day)]);
  assert.equal(receipts.reduce((s,r)=>s+r.change,0),-200);
  assert.equal((await call(uid)).passes.length,1);
  const report=await call(uid,pick);
  assert.equal(report.status,'open');
  assert.equal((await call(uid,{...pick,buy:true})).paid,0);
  assert.equal((await call(uid,{...pick,live:true})).report,undefined);
  assert.equal((await call(uid)).stats.balance,110);
  assert.equal((await call(918,pick)).status,'locked');
  const single={...pick,buy:true,rawId:'8197'};
  await call(918,single);
  assert.ok((await call(918)).owned['football:8197']);
  clock.now=()=>epoch+86400000;
  assert.equal((await call(uid,pick)).status,'unavailable');
  clock.now=()=>epoch;
});

test('buying a match creates a persistent favorite, removing it retains access',async()=>{
 const id=2110;
 await call(id);
 const item={id:'soccer/all:4120',kind:'football',rawId:'4120',date:'2026-12-20T12:00Z',league:'League',home:{name:'A'},away:{name:'B'}};
 const req={action:'forecast',kind:item.kind,rawId:item.rawId,item,buy:true};
 assert.equal((await call(id,req)).paid,50);
 assert.equal((await call(id)).saved[0].rawId,item.rawId);
 await call(id,{action:'favorite',category:'match',enabled:false,item});
 assert.equal((await call(id)).saved.length,0);
 assert.equal((await call(id,req)).paid,0);
 assert.equal((await call(id)).saved.length,0);
});

test('three shared attempts, crash loss, abandon, one completion and Moscow reset',async()=>{
 const id=2999;
 const before=Date.parse('2026-12-20T20:59:00Z');
 clock.now=()=>before;
 try{
  await call(id);
  const games=Array.from({length:6},()=>({action:'start',game:randomUUID(),team:1,rival:2}));
  const responses=await Promise.all(games.map(input=>call(id,input)));
  const accepted=games.filter((g,i)=>responses[i].started);
  assert.equal(accepted.length,3);
  const [closed,played,crash]=accepted;
  assert.equal((await call(id,crash)).started,false);
  const profile=await call(id);
  assert.equal(profile.attempts.left,0);
  assert.equal(profile.stats.balance,80);
  assert.equal(profile.stats.played,3);
  clock.now=()=>before+20000;
  const abandon={action:'abandon',game:closed.game};
  await call(id,abandon);
  await call(id,abandon);
  const shots=[[true,true,true],[false,false,false]];
  await assert.rejects(call(id,{...closed,action:'finish',shots}));
  await call(id,{...played,action:'finish',shots});
  const final=await call(id,{...played,action:'abandon'});
  assert.equal(final.stats.balance,95);
  assert.equal(final.stats.wins,1);
  assert.equal(final.history.filter(g=>g.scored==null).length,2);
  assert.equal((await call(id+1)).attempts.left,3);
  clock.now=()=>before+60000;
  assert.equal((await call(id)).attempts.left,3);
  assert.equal((await call(id,{...crash,game:randomUUID()})).attempts.left,2);
 }finally{clock.now=()=>epoch}
});

test('global results require neither an unlock nor a pass and contain no private fields',async()=>{
 const key='football:8064',kick=epoch-3600000;
 sqlite.prepare('INSERT INTO archive(key,kick,made,report,verdict) VALUES(?,?,?,?,?)').run(key,kick,kick-1,'{}',1);
 for(const id of [8157,8158]){
  const {results}=await call(id,{action:'results'});
  assert.deepEqual({...results.find(r=>r.key===key)},{key,kick,verdict:1});
 }
});

import {freeze,gradeSlips,moscowDay} from '../tgcloud/lib/slips.js';
import {confirmedResult} from '../tgcloud/lib/results.js';

test('immutable doubles: pre-kickoff only, no duplicate fixtures, no recovery on second pick',async()=>{
 const original=Date.now;
 const now=epoch;
 Date.now=()=>now;
 try{
  for(let i=0;i<7;i++){
   const kick=now+(i===5?-1:3600000)+1000*i;
   const picks=[{family:'result',key:'home',label:'П1',dec:1.55,probability:.64,score:.64},
      {family:'result',key:'away',label:'П2',dec:1.65,probability:.60,score:.60}];
   const report={home:'1',away:'2',kick,picks,evidence:i!==4};
   sqlite.prepare('INSERT INTO archive(key,kick,made,report) VALUES (?,?,?,?)').run(
     'football:leg'+i,kick,i===6?kick:now-1,JSON.stringify(report));
  }
  await Promise.all([freeze(db),freeze(db)]);
  const rows=sqlite.prepare('SELECT * FROM slips').all();
  assert.equal(rows.length,2);
  assert.equal(new Set(rows.flatMap(r=>[r.firstKey,r.secondKey])).size,4);
  const x=rows[0];
  assert.ok(x.made<x.firstKick&&x.made<x.secondKick);
  assert.equal(JSON.parse(x.legA).picks.length,1);
  assert.equal(moscowDay(Date.parse('2026-12-19T21:00:00Z')),'20261220');
  const before=await call(a,{action:'results'});
  assert.deepEqual(before.slips[0].labels,[null,null]);
  assert.ok(!JSON.stringify(before.slips).includes('П1'));
  const check=()=>sqlite.prepare('SELECT a,b FROM slips WHERE key=?').get(x.key);
  await gradeSlips(db,now+7200000,r=>r.key===x.firstKey?confirmedResult(r,[x.firstKick,['1','2'],[0,1]]):null);
  assert.deepEqual({...check()},{a:0,b:null});
  await gradeSlips(db,now+7200000,r=>confirmedResult(r,[r.kick,['1','2'],[1,0]]));
  assert.deepEqual({...check()},{a:0,b:1});
 }finally{Date.now=original}
});
