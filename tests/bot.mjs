import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {onMessage,onCallback} from '../tgcloud/lib/bot.js';

const user={id:8295132451,first_name:'Аня',username:'anna'};
const chat={id:user.id,type:'private'};
const command=(text,env)=>onMessage({from:user,chat,text},env);
const click=(data,env,overrides={})=>onCallback({from:user,id:'cb',message:{chat,message_id:7},data:'ap:'+data,...overrides},env);
function stub(){
 const calls=[];
 const api=new Proxy({},{get:(_,key)=>async args=>{
   calls.push([key,args]);
   if(key==='sendVideo')return {video:{file_id:'video'+(args.caption.startsWith('1.')?0:1)}};
 }});
 const db={get:()=>({accepted:1})};
 class InputFile{constructor(bytes,filename,opts){Object.assign(this,{bytes,filename,...opts})}}
 const fetch=async url=>({ok:true,arrayBuffer:async()=>readFileSync('public'+new URL(url).pathname)});
 return {api,cache:new Map(),calls,fetch,InputFile,db};
}
test('private start provides app, menu, help, shop and profile',async()=>{
 const env=stub();
 await command('/start welcome',env);
 const [method,first]=env.calls[0];
 assert.equal(method,'sendMessage');
 assert.deepEqual(env.calls.slice(1,3).map(([m])=>m),['sendVideo','sendVideo']);
 assert.match(first.text,/Привет, Аня!/);
 assert.ok(first.text.length<100);
 const buttons=first.reply_markup.inline_keyboard.flat();
 assert.ok(buttons.some(b=>b.web_app?.url==='https://app9216446989.tgcloud.ai/'));
 for(const key of ['profile','help','shop'])assert.ok(buttons.some(b=>b.callback_data==='ap:'+key));
 assert.ok(env.calls.some(([k,v])=>k==='setMyCommands'&&v.commands.some(b=>b.command==='profile')));
 assert.ok(env.calls.some(([k,v])=>k==='setChatMenuButton'&&v.chat_id===user.id));
});
test('help sends two silent clips and keeps the controls below them',async()=>{
 const env=stub();await click('help',env);
 assert.deepEqual(env.calls.map(c=>c[0]),['answerCallbackQuery','sendVideo','sendVideo','sendMessage']);
 const clips=env.calls.slice(1,3).map(c=>c[1].video);
 assert.equal(clips.length,2);
 for(const clip of clips){
  assert.equal(clip.type,'video/mp4');
  const bytes=Buffer.from(clip.bytes);
  assert.ok(bytes.includes(Buffer.from('vide')));
  assert.ok(!bytes.includes(Buffer.from('soun')));
 }
 const info=env.calls.at(-1)[1];
 assert.match(info.text,/экспресса/);
 assert.ok(info.reply_markup.inline_keyboard.flat().some(b=>b.web_app?.url.endsWith('?view=express')));
 await command('/help',env);
 assert.deepEqual(env.calls.slice(-3,-1).map(v=>v[1].video),['video0','video1']);
});
test('failed uploads show retry callbacks only, never URL buttons',async()=>{
 const env=stub();
 env.api={sendMessage:env.api.sendMessage,sendVideo:async()=>{throw {code:400}}};
 await command('/help',env);
 const buttons=env.calls[0][1].reply_markup.inline_keyboard.flat();
 assert.equal(buttons.filter(b=>b.callback_data?.startsWith('ap:video')).length,2);
 assert.ok(!JSON.stringify(env.calls).includes('.mp4'));
});
test('new visitor must use the consent checkbox issued by this bot',async()=>{
 const env=stub();
 let accepted=false;
 env.db={get:()=>accepted?{accepted:1}:null,run:()=>{accepted=true}};
 await command('/start',env);
 assert.deepEqual(env.calls.map(c=>c[0]),['sendMessage']);
 const reply_markup=env.calls[0][1].reply_markup;
 const cb=reply_markup.inline_keyboard.flat().find(b=>b.text.startsWith('☐')).callback_data;
 await click(cb.slice(3),env);
 assert.equal(accepted,false);
 await click(cb.slice(3),env,{message:{chat,message_id:7,reply_markup}});
 assert.equal(accepted,true);
 assert.equal(env.calls.filter(c=>c[0]==='sendVideo').length,2);
});
test('never show account data in a group, on forwarded buttons or with fabricated packs',async()=>{
 const env=stub();
 env.db={get(){assert.fail()},run(){assert.fail()}};
 for(const target of [{...chat,type:'group'},{...chat,id:47}]){
   await onMessage({from:user,text:'/profile',chat:target},env);
   await click('profile',env,{message:{chat:target,message_id:3}});
 }
 await click('stars:500',env);
 assert.deepEqual(env.calls.map(c=>c[0]),Array(3).fill('answerCallbackQuery'));
});
test('all navigation buttons use recognised views and fit Telegram callback limits',async()=>{
 const env=stub();
 for(const name of ['app','favorites','game','help','start'])await command('/'+name,env);
 for(const [,args] of env.calls){
   for(const b of args.reply_markup?.inline_keyboard.flat()||[]){
     if(b.callback_data)assert.ok(Buffer.byteLength(b.callback_data)<=64);
     if(b.web_app)assert.match(b.web_app.url,/^https:\/\/app9216446989\.tgcloud\.ai\/(?:\?view=(?:game|favorites|express|schedule|day|results))?$/);
   }
 }
});
