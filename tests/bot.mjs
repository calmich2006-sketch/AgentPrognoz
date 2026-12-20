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
   if(key==='sendMediaGroup')return args.media.map((_,i)=>({video:{file_id:'video'+i}}));
 }});
 return {api,cache:new Map(),calls};
}
test('private start provides app, menu, help, shop and profile',async()=>{
 const env=stub();
 await command('/start welcome',env);
 const [method,first]=env.calls[0];
 assert.equal(method,'sendMessage');
 assert.equal(env.calls[1][0],'sendMediaGroup');assert.equal(env.calls[1][1].media.length,2);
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
 assert.deepEqual(env.calls.map(c=>c[0]),['answerCallbackQuery','sendMediaGroup','sendMessage']);
 const clips=env.calls[1][1].media;
 assert.equal(clips.length,2);
 for(const clip of clips){
  assert.equal(clip.type,'video');
  const bytes=readFileSync('public'+new URL(clip.media).pathname);
  assert.ok(bytes.includes(Buffer.from('vide')));
  assert.ok(!bytes.includes(Buffer.from('soun')));
 }
 const info=env.calls.at(-1)[1];
 assert.match(info.text,/экспресса/);
 assert.ok(info.reply_markup.inline_keyboard.flat().some(b=>b.web_app?.url.endsWith('?view=express')));
 await command('/help',env);
 assert.deepEqual(env.calls.at(-2)[1].media.map(v=>v.media),['video0','video1']);
});
test('fallback links still provide both guides if Telegram cannot deliver media',async()=>{
 const env=stub();
 const sendMessage=env.api.sendMessage;
 env.api={sendMessage,sendMediaGroup:async()=>{throw {code:400}}};
 await command('/help',env);
 assert.equal(env.calls[0][1].reply_markup.inline_keyboard.flat().filter(b=>b.url?.endsWith('.mp4')).length,2);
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
