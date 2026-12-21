import {prepare} from '../tgcloud/lib/prepare.js';
import {seriesReport} from '../tgcloud/lib/series.js';

// Private build-time standby for a missed task. Never export to public/.
// Only a record already generated before kickoff may be restored.
export async function addForm(headers,now){
 const jobs=[...headers].filter(([key,h])=>{
   const c=h.competitions[0],kick=Date.parse(c.date);
   return key.startsWith('football:')&&c.status.type.state==='pre'&&kick>now&&kick<now+8*86400000;
 });
 let i=0,count=0;
 jobs.sort((a,b)=>Date.parse(a[1].competitions[0].date)-Date.parse(b[1].competitions[0].date));
 const stop=Date.now()+90000;
 async function enrich(){
   while(i<jobs.length&&Date.now()<stop){
     const [,h]=jobs[i++];
     try{
       const resp=await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event='+h.id,{signal:AbortSignal.timeout(4500)});
       if(!resp.ok)continue;
       const data=await resp.json(),c=data.header?.competitions?.[0],original=h.competitions[0];
       if(String(data.header?.id)!==h.id||!c||Date.parse(c.date)!==Date.parse(original.date))continue;
       if(c.status?.type?.state!=='pre'){headers.delete('football:'+h.id);continue}
       if(!original.competitors.every(t=>c.competitors?.some(u=>u.homeAway===t.homeAway&&String(t.team?.id)===String(u.team?.id||u.id))))continue;
       h.league.id??=data.header.league?.id;
       h.lastFiveGames=data.lastFiveGames;
       h.pickcenter=data.pickcenter;
       count++;
     }catch{}
   }
 }
 await Promise.all(Array.from({length:5},enrich));
 console.log('Prematch summaries',count,'of',jobs.length);
}

export function seal(headers,ice,cyber,{epl,stats},clock=Date.now){
 const out=[];
 function add(key,report){
   const made=clock();
   if(report?.picks?.length!==2||report.live||!(report.kick>made&&report.kick<=made+8*86400000))return;
   out.push({key,made,report});
 }
 for(const row of ice.rows)headers.set('hockey:'+row.id,row);
 for(const [key,header] of headers){
   const [kind,rawId]=key.split(':');
   const kick=Date.parse(header.competitions[0].date);
   if(kick<=clock()||kick>clock()+8*86400000)continue;
   add(key,prepare({header,lastFiveGames:header.lastFiveGames,pickcenter:header.pickcenter},kind,rawId,clock(),epl,stats));
 }
 for(const feed of cyber)for(const e of feed.rows){
   const report=seriesReport(e,clock());
   e.offer=!!report;
   add('esports:'+e.rawId,report);
 }
 const counts={};
 for(const {key} of out){
   const kind=key.split(':')[0];counts[kind]=(counts[kind]||0)+1;
 }
 console.log('Recalculated by sport',JSON.stringify(counts));
 return out;
}
