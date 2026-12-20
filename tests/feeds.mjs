import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unpack,matchDay} from '../tgcloud/lib/esports.js';
import {khlHeader} from '../tgcloud/lib/khl.js';
const html=readFileSync('public/index.html','utf8');
test('ESPN preserves zero, display values and full period arrays',()=>{
 const score=new Function(html.slice(html.indexOf('function pointsOf('),html.indexOf('function eventFrom('))+';return liveScore')();
 for(const input of [0,'0',{value:0},{displayValue:'0'}])assert.equal(score({score:input},2),'0');
 assert.equal(score({linescores:[{value:1},{displayValue:'2'}]},2),'3');
 assert.equal(score({linescores:[{value:1}]},2),null);
 assert.equal(score({linescores:[{value:1},{}]},2),null);
 for(const input of ['',null,'–',undefined,{}])assert.equal(score({score:input},2),null);
});
test('KHL uses reported live periods, never invents 0:0',()=>{
 const event={khl_id:902376,game_state_key:'in_progress',start_at:Date.now(),period:2,
  team_a:{khl_id:7,name:'А'},team_b:{khl_id:8,name:'Б'},scores:{first_period:'0:2'}};
 const scores=()=>khlHeader(event).competitions[0].competitors.map(t=>t.score);
 assert.deepEqual(scores(),[null,null]);
 event.scores.second_period='1:0';
 assert.deepEqual(scores(),['1','2']);
 event.score='0 : 0';
 assert.deepEqual(scores(),['0','0']);
});
test('Moscow match calendar separates tournaments, ignores replays, future 0:0 and other sports',()=>{
 const now=Date.parse('2026-12-19T21:40Z'),day=matchDay(now);
 assert.equal(day,'2026-12-20');
 const link=(type,id)=>({data:{type,id}});
 const game=(id,d,time='00:15',extra={})=>({id,attributes:{date:day,time,format:'bestOf3',...extra},relationships:{
  discipline:link('discipline',d),participant1:link('match_participant','1'),participant2:link('match_participant','2'),stage:link('stage','3')}});
 const page={data:[game('11','21'),game('12','22','02:00'),game('13','22','00:00',{isReplay:true}),game('14','31')],
  included:[{type:'team',id:'2',attributes:{title:'Opponent'}},{type:'stage',id:'3',attributes:{title:'Cup'}},{type:'team',id:'1',attributes:{title:'Test',logo:'aa/abc.png'}},
   ...['1','2'].map(id=>({type:'match_participant',id,attributes:{matchScore:0},relationships:{team:link('team',id)}}))]};
 const rows=unpack(page,day,now);
 assert.deepEqual(rows.map(r=>r.country),['Dota 2','CS2']);
 assert.equal(rows[0].date,'2026-12-19T21:15:00.000Z');
 assert.equal(rows[0].home.score,'0');assert.ok(rows[0].live);
 assert.equal(rows[1].home.score,null);assert.ok(!rows[1].live);
 assert.match(rows[1].home.logo,/images\.cybersport\.ru/);
 assert.equal(rows[0].league,'Cup');assert.equal(rows[1].detail,'BO3');
});
test('voice clips exist for each market without odds or percentages',()=>{
 const {voiceBank,voicePlan}=new Function(html.slice(html.indexOf('const voiceBank='),html.indexOf('function voiceMessage('))+';return {voiceBank,voicePlan}')();
 for(const file of new Set(Object.values(voiceBank).map(c=>c[0])))assert.ok(readFileSync('public/denis'+file+'.mp3').length>10000);
 for(const family of ['result','btts','home','away','total','yellow','corners','sot']){
  const clips=voicePlan({family,key:family==='btts'?'no':'1X',line:3.5,direction:1},{kind:'football'},'3 из 5 · 2 из 5');
  assert.ok(clips.length>=4&&clips.every(k=>voiceBank[k]&&!/^p\d+$/.test(k)));
 }
});
test('startup loads split crest bundles, isolating corrupt entries and missing packs',async()=>{
 const code=html.slice(html.indexOf('async function loadCrests('),html.indexOf('async function boot('));
 const urls=[],out=new Map();
 const load=new Function('fetch','bundled','ready',code+';return loadCrests')(async url=>{
   urls.push(url);
   if(url==='./crests2.json')throw Error('offline');
   return {ok:true,json:async()=>url==='./crests.json'?
     {more:2,bad:'data:image/png;base64,%%%',first:'data:image/webp;base64,MTIz'}:
     {second:'data:image/png;base64,NDU2'}};
 },out,false);
 try{
   await load();
   assert.deepEqual(urls,['./crests.json','./crests1.json','./crests2.json']);
   assert.deepEqual([...out.keys()].sort(),['first','second']);
   assert.equal(await (await fetch(out.get('second'))).text(),'456');
 }finally{for(const url of out.values())URL.revokeObjectURL(url)}
});
