import {regulation} from '../tgcloud/lib/results.js';
import {collectDay,matchDay} from '../tgcloud/lib/esports.js';

const day=86400000;
async function collect(n,load){
 const out=[];
 let next=0;
 const stop=Date.now()+45000;
 await Promise.all(Array.from({length:4},async()=>{
   while(next<n&&Date.now()<stop){
     const i=next++;
     try{out.push(...await load(i))}catch{ /* Skip incomplete dates. */ }
   }
 }));
 return out;
}

// Give the last ten games exponentially decreasing weight. Regulation only.
export function addIceRates(headers,events,now){
 const seen=new Set(),history=new Map();
 for(const event of events){
   const c=event.competitions?.[0],status=c?.status||event.status;
   const at=Date.parse(c?.date||event.date);
   if(!event.id||seen.has(String(event.id))||!status?.type?.completed||status.type.state!=='post'||
      !(at<now&&at>now-32*day)||/CANCEL|POSTPON|VOID|AWARD/.test(status.type.name))continue;
   const goals=regulation('hockey',{...c,status});
   if(!goals)continue;
   seen.add(String(event.id));
   for(const [i,role] of ['home','away'].entries()){
     const team=c.competitors.find(t=>t.homeAway===role);
     const id=String(team.team?.id||team.id);
     if(!history.has(id))history.set(id,[]);
     history.get(id).push({at,role,scored:goals[i],allowed:goals[1-i]});
   }
 }
 let count=0;
 for(const [key,h] of headers){
   if(!key.startsWith('hockey:'))continue;
   const c=h.competitions[0];
   if(c.status.type.state!=='pre'||Date.parse(c.date)<=now)continue;
   const form=['home','away'].map(role=>{
     const side=c.competitors.find(t=>t.homeAway===role);
     const games=(history.get(String(side.team?.id||side.id))||[]).sort((a,b)=>b.at-a.at).slice(0,10);
     if(games.length<4)return null;
     const weights=games.map((g,i)=>.88**i*(g.role===role?1.25:1));
     const mean=field=>games.reduce((s,g,i)=>s+Math.min(g[field],8)*weights[i],0)/weights.reduce((a,b)=>a+b,0);
     return {n:games.length,attack:mean('scored'),concede:mean('allowed')};
   });
   if(form.includes(null))continue;
   h.rates=form.map((g,i)=>(g.attack+form[1-i].concede)/2);
   h.formStats=form;
   count++;
 }
 return count;
}

export function addMaps(calendar,events,now){
 const history=new Map(),seen=new Set();
 for(const e of events){
   const at=Date.parse(e.date);
   if(!e.completed||e.live||!(at<now&&at>now-15*day)||!e.rawId||seen.has(e.rawId))continue;
   const target=({BO1:1,BO3:2,BO5:3})[e.detail];
   const scores=[e.home.score,e.away.score];
   if(!scores.every(s=>/^[0-3]$/.test(String(s)))||Math.max(...scores)!==target||+scores[0]===+scores[1])continue;
   seen.add(e.rawId);
   [e.home,e.away].forEach((team,i)=>{
     const k=e.discipline+':'+team.id;
     if(!history.has(k))history.set(k,[]);
     history.get(k).push({id:e.rawId,at,won:+scores[i],lost:+scores[1-i]});
   });
 }
 let count=0;
 for(const e of calendar.flatMap(d=>d.rows)){
   if(e.state!=='pre'||Date.parse(e.date)<=now)continue;
   const form=[e.home,e.away].map(t=>{
     const games=(history.get(e.discipline+':'+t.id)||[]).filter(g=>g.id!==e.rawId).sort((a,b)=>b.at-a.at).slice(0,10);
     return {n:games.length,won:games.reduce((s,g)=>s+g.won,0),lost:games.reduce((s,g)=>s+g.lost,0)};
   });
   if(form.every(t=>t.n>=3)){e.mapForm=form;count++}
 }
 return count;
}

export async function collectRecent(headers,calendar,now){
 const get=url=>fetch(url,{signal:AbortSignal.timeout(6000)});
 const [ice,series]=await Promise.all([
   collect(31,async i=>{
     const date=new Date(now-i*day).toISOString().slice(0,10).replace(/-/g,'');
     const res=await get('https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates='+date+'&limit=100');
     return res.ok?(await res.json()).events:[];
   }),
   collect(13,async i=>(await collectDay(get,matchDay(now,-2-i),now)).rows)
 ]);
 console.log('NHL regulation form',addIceRates(headers,ice,now),
   'series with recent map history',addMaps(calendar,[...series,...calendar.flatMap(d=>d.rows)],now));
}
