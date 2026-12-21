import {syncForecasts,sameFixture} from '../tgcloud/lib/revisions.js';
import {allowed,accept,requestData,policy,agreement,version} from '../tgcloud/lib/privacy.js';
import {refreshArchive} from '../tgcloud/lib/recap.js';
import {publicCalendar} from '../tgcloud/lib/esports.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {checkout,newInvoice,checkInvoice} from '../tgcloud/lib/payments.js';
import {balanceSQL,postOperation} from '../tgcloud/lib/wallet.js';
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
const endpoint = new Function('syncForecasts','sameFixture','allowed','accept','policy','agreement','version','refreshArchive','publicCalendar','finals','iceSnapshot','cyber','sealed','balanceSQL','newInvoice','checkInvoice','api','postOperation','cache','db','EndpointError','makeForecast','publish','Date',source.replace(/^import .*;/gm,'').replace('export default','return'))(syncForecasts,sameFixture,allowed,accept,policy,agreement,version,refreshArchive,publicCalendar,{},null,[],[],balanceSQL,newInvoice,checkInvoice,{createInvoiceLink:async p=>'https://t.me/$'+p.payload},postOperation,{get:async()=>null},db,Error,makeForecast,publish,TestDate);
const rawCall=(id,input={})=>endpoint(input,{initData:{user:{id,first_name:'Test'}}});
const call=async(id,input={})=>{
 if(!await allowed(db,id))await accept(db,id,'test');
 return rawCall(id,input);
};
test('explicit consent gates both devices and prevents writes on withdrawal',async()=>{
 const id=9912345;
 const initial=await rawCall(id);
 assert.equal(initial.consentRequired,true);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM accounts WHERE owner=?').get(id).n,0);
 assert.equal((await rawCall(id,{action:'documents'})).agreement,agreement);
 await assert.rejects(rawCall(id,{action:'consent',version,accepted:false}));
 await assert.rejects(rawCall(id,{action:'consent',version:'old',accepted:true}));
 await rawCall(id,{action:'consent',version,accepted:true});
 assert.equal((await rawCall(id)).stats.balance,120);
 await requestData(db,id,'withdraw');
 assert.equal((await rawCall(id,{action:'theme',theme:'light'})).consentRequired,true);
 assert.equal((await rawCall(id,{action:'invoice',amount:200})).consentRequired,true);
 await accept(db,id,'bot');
 assert.equal((await rawCall(id)).theme,'dark');
 assert.equal((await rawCall(id)).awarded,0);
});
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
  assert.equal((await call(a)).stats.balance,130);
  assert.equal((await call(b,{action:'history',offset:0})).history.length,0);
  clock.now=()=>epoch;
  const second=randomUUID();
  await call(a,{...start,game:second});
  clock.now=()=>epoch+40000;
  const result=await call(a,{...finish,game:second,shots:[Array(6).fill(false),[false,false,false,false,false,true]]});
  assert.deepEqual({...result.stats},{balance:110,played:2,wins:1,goals:3});
  assert.equal(result.history.length,2);
  assert.equal((await call(b)).stats.balance,120);
});

test('two devices, permanent unique colors, Moscow midnight and no catch-up',async()=>{
  const id=101;
  clock.now=()=>Date.parse('2026-12-19T20:59:59Z');
  const opens=await Promise.all(Array.from({length:10},()=>call(id)));
  assert.equal(opens.reduce((n,x)=>n+x.awarded,0),20);
  const {color}=opens[0];
  assert.match(color,/^#[0-9A-F]{6}$/);
  assert.ok(opens.every(x=>x.color===color && x.stats.balance===120 && !x.stats.played));
  const other=await call(102,{color,owner:id,day:0,points:10000});
  assert.notEqual(other.color,color);
  assert.equal(other.stats.balance,120);
  assert.throws(()=>sqlite.prepare('UPDATE rewards SET color=? WHERE owner=102').run(color),/UNIQUE/);
  const update=await call(id,{action:'theme',theme:'light',color:other.color});
  assert.equal(update.color,color);
  assert.equal(update.awarded,0);
  clock.now=()=>Date.parse('2026-12-19T21:00:00Z');
  const next=await call(id);
  assert.equal(next.stats.balance,140);
  assert.equal(next.awarded,20);
  assert.equal(next.color,color);
  clock.now=()=>epoch;
  assert.equal((await call(id)).awarded,0);
  clock.now=()=>epoch+7*86400000;
  assert.equal((await call(id)).stats.balance,160);
});

test('one purchase per owner and event, including concurrent taps and retries',async()=>{
  clock.now=()=>epoch;
  const [u,v]=[917,918];
  const args={action:'forecast',kind:'football',rawId:'567',cost:0,balance:9999,owner:v};
  assert.equal((await call(u)).stats.balance,120);
  await call(v);
  const locked=await call(u,args);
  assert.equal(locked.status,'locked');
  assert.equal(locked.report,undefined);
  assert.equal(locked.balance,120);
  const open=await Promise.all(Array.from({length:8},()=>call(u,{...args,buy:true})));
  assert.equal(open.reduce((n,x)=>n+x.paid,0),120);
  assert.ok(open.every(x=>x.report.picks.length===2&&x.balance===0));
  assert.equal((await call(u,args)).status,'open');
  assert.equal((await call(v,args)).status,'locked');
  assert.equal((await call(v)).stats.balance,120);
  assert.equal((await call(v,{...args,rawId:'999',buy:true})).status,'unavailable');
  assert.equal((await call(u)).stats.balance,0);
  const more=await Promise.all(['568','569','570'].map(rawId=>call(u,{...args,rawId,buy:true})));
  assert.equal(more.filter(r=>r.status==='insufficient'&&!r.report).length,3);
  assert.equal((await call(u)).stats.balance,0);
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
test('Stars payments, day passes, automatic favorites and live cutoff',async()=>{
  const uid=10004;
  const demo={action:'demo',request:randomUUID(),amount:200};
  const day={action:'day',day:'20261220',start:Date.parse('2026-12-19T21:00Z'),end:Date.parse('2026-12-20T21:00Z')};
  const pick={action:'forecast',kind:'football',rawId:'8199',date:'2026-12-20T12:00Z'};
  await call(uid);
  assert.equal((await call(uid,day)).status,'insufficient');
  await assert.rejects(call(uid,demo));
  await assert.rejects(call(uid,{action:'invoice',amount:1500}));
  const {order}=await call(uid,{action:'invoice',amount:500});
  assert.equal((await call(uid+1,{action:'checkInvoice',order})).status,'unknown');
  const pay={currency:'XTR',total_amount:150,invoice_payload:order,telegram_payment_charge_id:'abc'};
  const valid=async overrides=>{
    let answer;
    await checkout({from:{id:uid},id:'query',...pay,...overrides},{db,api:{answerPreCheckoutQuery:r=>answer=r}});
    return answer.ok;
  };
  for(const bad of [{from:{id:uid+1}},{currency:'USD'},{total_amount:1}])assert.equal(await valid(bad),false);
  assert.equal(await valid({}),true);
  assert.equal((await call(uid)).stats.balance,120);
  const event={from:{id:uid},chat:{id:uid,type:'private'},successful_payment:pay};
  await Promise.all([0,1].map(()=>onMessage(event,{db,api:{sendMessage(){}}})));
  assert.equal(await valid({}),false);
  assert.equal((await call(uid,{action:'checkInvoice',order})).balance,620);
  const receipts=await Promise.all([call(uid,day),call(uid,day)]);
  assert.equal(receipts.reduce((s,r)=>s+r.change,0),-400);
  assert.equal((await call(uid)).passes.length,1);
  const report=await call(uid,pick);
  assert.equal(report.status,'open');
  assert.equal((await call(uid,{...pick,buy:true})).paid,0);
  assert.equal((await call(uid,{...pick,live:true})).report,undefined);
  assert.equal((await call(uid)).stats.balance,220);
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
 assert.equal((await call(id,req)).paid,120);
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
  assert.equal(profile.stats.balance,60);
  assert.equal(profile.stats.played,3);
  clock.now=()=>before+20000;
  const abandon={action:'abandon',game:closed.game};
  await call(id,abandon);
  await call(id,abandon);
  const shots=[[true,true,true],[false,false,false]];
  await assert.rejects(call(id,{...closed,action:'finish',shots}));
  await call(id,{...played,action:'finish',shots});
  const final=await call(id,{...played,action:'abandon'});
  assert.equal(final.stats.balance,90);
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

test('results exclude backdated predictions and keep ungraded fixtures separate',async()=>{
 const kick=epoch-900000;
 for(const [key,made,v] of [['late',kick,1],['pending',kick-1,null],['early',kick-1,0]]){
   sqlite.prepare('INSERT INTO archive(key,kick,made,report,verdict) VALUES(?,?,?,?,?)').run(key,kick,made,'{}',v);
 }
 const response=await call(a,{action:'results'});
 assert.ok(!('slips' in response));
 const byKey=new Map(response.results.map(r=>[r.key,r.verdict]));
 assert.equal(byKey.has('late'),false);
 assert.equal(byKey.get('pending'),null);
 assert.equal(byKey.get('early'),0);
});

import {onMessage,onCallback} from '../tgcloud/lib/bot.js';

test('chat wallet and Mini App share a balance, concurrent taps credit once, daily bonus stays in app',async()=>{
 const uid=8902000001,from={id:uid,first_name:'Тест'},chat={id:uid,type:'private'};
 const replies=[];
 const api={sendMessage:r=>replies.push(r),editMessageText:r=>replies.push(r),answerCallbackQuery:()=>{}};
 const env={api,db};
 await accept(db,uid,'bot');
 await onMessage({from,chat,text:'/shop'},env);
 const shop=replies[0];
 assert.match(shop.text,/100 билетов/);
 const buttons=shop.reply_markup.inline_keyboard.flat().filter(b=>b.callback_data?.startsWith('ap:stars:'));
 assert.deepEqual(buttons.map(b=>b.text.match(/\d+/g).map(Number)),[[100,50],[200,100],[500,150],[1000,200]]);
 let invoice;
 api.sendInvoice=r=>invoice=r;
 await onCallback({id:'cb',from,data:buttons[0].callback_data,message:{...shop,chat,message_id:151}},env);
 assert.equal(invoice.currency,'XTR');
 assert.equal(invoice.prices[0].amount,50);
 const first=await call(uid);
 assert.equal(first.awarded,20);assert.equal(first.stats.balance,120);
 const pay={currency:'XTR',total_amount:50,invoice_payload:invoice.payload,telegram_payment_charge_id:'abc-2'};
 api.answerPreCheckoutQuery=r=>assert.ok(r.ok);
 await checkout({from,id:'q',...pay},env);
 await onMessage({from,chat,successful_payment:pay},env);
 await onMessage({from,chat,text:'/profile'},env);
 assert.match(replies.at(-1).text,/220 билетов/);
 assert.ok(replies.at(-1).text.includes(first.color));
 await onMessage({from,chat,refunded_payment:pay},env);
 await onMessage({from,chat,successful_payment:pay},env);
 assert.equal((await call(uid)).stats.balance,120);
 assert.equal((await call(uid+1)).stats.balance,120);
});

test('yesterday in the bot uses the same archived verdict, excludes late and pending games',async()=>{
 const uid=8902000002,from={id:uid},chat={id:uid,type:'private'};
 const t=Date.parse('2026-12-16T13:00:00Z');
 for(const [key,verdict,delay] of [['won',1,-1],['lost',0,-1],['unknown',null,-1],['invalid',1,1]]){
  sqlite.prepare('INSERT INTO archive(key,kick,made,report,verdict) VALUES (?,?,?,?,?)').run('daily:'+key,t,t+delay,'{}',verdict);
 }
 let text;
 await onMessage({from,chat,text:'/results'},{api:{sendMessage:r=>{text=r.text}},
  db:{get:(sql,args)=>sql.includes('consents')?{accepted:1}:db.get(sql,{':start':t-3600000,':end':t+3600000})}});
 assert.match(text,/1 из 2 матчей · 50%/);
});

test('recover only genuine pre-match pairs and settle without a scheduler or a second charge',async()=>{
 const kick=epoch-4800000,report={kick,home:'11',away:'22',picks:[
  {family:'result',key:'away'},{family:'total',direction:1,line:2.5}]};
 for(const [id,updated] of [[5521,kick-60000],[5522,kick+1]]){
  sqlite.prepare('INSERT INTO unlocks(key,owner,cost,purchased,updated,payload) VALUES(?,?,?,?,?,?)')
    .run('99912:football:'+id,99912,50,updated,updated,JSON.stringify(report));
 }
 const finals={'football:5521':[kick,['11','22'],[3,1]],'football:5522':[kick,['11','22'],[3,1]]};
 await refreshArchive(db,null,epoch,{finals});
 const archive=sqlite.prepare("SELECT key,verdict FROM archive WHERE key LIKE 'football:552%'").all();
 assert.equal(archive.length,1);assert.equal(archive[0].verdict,1);
 assert.equal(archive[0].key,'football:5521');
 assert.equal(sqlite.prepare('SELECT sum(cost) AS n FROM unlocks WHERE owner=99912').get().n,100);
});
test('esports uses the same server wallet and never charges a live game',async()=>{
 const id=92456,request={action:'forecast',kind:'esports',rawId:'101999',date:new Date(epoch+86400000).toISOString()};
 await call(id);
 assert.equal((await call(id,{...request,buy:true,live:true})).status,'unavailable');
 assert.equal((await call(id,request)).status,'locked');
 assert.equal((await call(id,{...request,buy:true})).paid,120);
 assert.equal((await call(id,{...request,buy:true})).paid,0);
 assert.equal((await call(id)).stats.balance,0);
});

import {reconcile,reconcilePayment} from '../tgcloud/lib/reconcile.js';
test('the bot ledger restores a missed Stars receipt once, validates the buyer and tracks refunds',async()=>{
 const id=732100;
 await call(id);
 const {key}=await newInvoice(db,id,200);
 const tx={id:'telegram-stars-paid',amount:100,source:{type:'user',transaction_type:'invoice_payment',user:{id},invoice_payload:key}};
 assert.equal(await reconcilePayment(db,tx),false);
 await checkout({from:{id},id:'recover',currency:'XTR',total_amount:100,invoice_payload:key},
   {db,api:{answerPreCheckoutQuery:({ok})=>assert.ok(ok)}});
 for(const change of [{amount:50},{amount:-100},{source:{...tx.source,user:{id:id+1}}},
   {source:{...tx.source,transaction_type:'gift_purchase'}},{source:{...tx.source,invoice_payload:'unrelated'}}]){
   assert.equal(await reconcilePayment(db,{...tx,...change}),false);
 }
 const kv=new Map(),api={getStarTransactions:async()=>({transactions:[tx]}),getMyStarBalance:async()=>({amount:100})};
 assert.equal(await reconcile(db,api,kv),1);
 assert.equal(await reconcile(db,api,kv),0);
 assert.equal(kv.get('stars:balance').amount,100);
 assert.equal((await checkInvoice(db,id,key)).balance,320);
 const refund={id:tx.id,amount:-100,receiver:{...tx.source,invoice_payload:undefined}};
 assert.equal(await reconcilePayment(db,refund),true);
 assert.equal(await reconcilePayment(db,tx),false);
 assert.equal((await checkInvoice(db,id,key)).balance,120);
});

test('bulk archive recovers 130 sealed pregame pairs without overwriting existing results',async()=>{
 const now=epoch,kick=epoch-1000000,made=kick-600000;
 const build=(i)=>({key:'football:'+(740000+i),made,report:{kick,home:'11',away:'22',
    picks:[{family:'total',direction:1,line:2.5},{family:'result',key:'home'}]}});
 const valid=Array.from({length:130},(_,i)=>build(i));
 const sealed=[...valid,{...build(130),made:kick}];
 const finals=Object.fromEntries(sealed.map(({key},i)=>[key,[kick+(i===0?300000:0),['11','22'],[i%2,0]]]));
 await refreshArchive(db,null,now,{sealed,finals});
 const first=db.get("SELECT * FROM archive WHERE key='football:740000'",{});
 assert.equal(first.verdict,0);
 assert.equal(first.kick,kick+300000);
 assert.equal(JSON.parse(first.report).kick,kick);
 assert.equal(db.get("SELECT count(*) n FROM archive WHERE key LIKE 'football:740%' AND verdict IS NOT NULL",{}).n,130);
 const results=(await call(998011,{action:'results'})).results.filter(r=>r.key.startsWith('football:740'));
 assert.equal(results.length,130);
 assert.equal(results.filter(r=>r.verdict===1).length,65);
 await refreshArchive(db,null,now,{sealed,finals:{[first.key]:[kick,['11','22'],[5,0]]}});
 assert.equal(db.get("SELECT verdict FROM archive WHERE key='football:740000'",{}).verdict,0);
});

test('revision reaches existing buyers and day passes once without rewriting receipts or settled results',async()=>{
 const id=710011,kick=epoch+4*3600000,rawId='7000038',key='football:'+rawId;
 const pick={family:'result',key:'home',label:'Победа',reason:'Форма',probability:.58,dec:1.75};
 const old={kick,home:'11',away:'22',evidence:true,inputs:2,picks:[pick,{...pick,family:'total',key:'over'}]};
 const req={action:'forecast',kind:'football',rawId};
 await call(id);
 sqlite.prepare('INSERT INTO archive(key,kick,made,report) VALUES (?,?,?,?)').run(key,kick,epoch-1000,JSON.stringify(old));
 assert.equal((await call(id,{...req,buy:true})).paid,120);
 const now=epoch+10000;
 const report={...old,inputs:3,picks:[{...pick,label:'Новый прогноз'},old.picks[1]]};
 const next={key,report,made:now};
 const run=(r=next,t=now)=>syncForecasts(db,t,[r],()=>t);
 assert.equal((await run()).updated,1);
 assert.equal((await run()).updated,0);
 const updated=await call(id,req);
 assert.equal(updated.paid,0);
 assert.equal(updated.report.picks[0].label,'Новый прогноз');
 assert.equal(updated.balance,0);
 const receipt=sqlite.prepare('SELECT cost,payload FROM unlocks WHERE owner=?').get(id);
 assert.equal(receipt.cost,120);
 assert.deepEqual(JSON.parse(receipt.payload),old);
 await call(id+1);
 assert.equal((await call(id+1,req)).status,'locked');
 sqlite.prepare('INSERT INTO operations(key,owner,delta,added,begins,ends) VALUES(?,?,?,?,?,?)')
    .run('pass-test',id+1,-400,epoch,epoch,kick+1);
 assert.equal((await call(id+1,req)).report.picks[0].label,'Новый прогноз');
 for(const [patch,t] of [[{away:'33'},now+1],[{inputs:1},now+1],[{live:true},now+1],[{kick:kick+1},now+1],[{inputs:4},kick]]){
   assert.equal((await run({...next,report:{...report,...patch},made:now+1},t)).updated,0);
 }
 sqlite.prepare('UPDATE archive SET verdict=0 WHERE key=?').run(key);
 assert.equal((await run({...next,report:{...report,inputs:5},made:now+2},now+2)).updated,0);
 assert.equal(db.get('SELECT count(*) n FROM forecastHistory WHERE event=:key',{':key':key}).n,1);
});
