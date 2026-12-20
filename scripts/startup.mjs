// Produce the first screen at build time. Never include a user's data or picks.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {agreement,policy} from '../tgcloud/lib/privacy.js';

const day=86400000;
async function pool(items,n,job){
 let cursor=0;
 await Promise.all(Array.from({length:n},async()=>{
   while(cursor<items.length){
     const item=items[cursor++];
     try{await job(item)}catch{}
   }
 }));
}
export function eventRow(raw,path,feedDay){
 const c=raw.competitions?.[0],status=c?.status||raw.status,type=status?.type;
 const date=c?.date||raw.date;
 if(!type||!raw.id||!Number.isFinite(Date.parse(date))||!/^(pre|in|post)$/.test(type.state)||
    /CANCEL|POSTPON|ABANDON|SUSPEND|DELAY/i.test(type.name))return;
 const kind=path.startsWith('soccer/')?'football':'hockey';
 const pair=['home','away'].map(side=>{
  const t=c.competitors?.find(r=>r.homeAway===side),team=t?.team;
  const name=team?.displayName||team?.name;
  if(!team?.id||!name||/^(tba|tbd|unknown|winner of .+|loser of .+)$/i.test(name))return;
  const icon=kind==='football'?'soccer/500/'+team.id:'nhl/500/'+team.abbreviation?.toLowerCase();
  const fallback='https://a.espncdn.com/i/teamlogos/'+icon+'.png';
  const logo=team.logo||team.logos?.[0]?.href||fallback;
  const score=t.score?.value??t.score?.displayValue??t.score;
  return {id:String(team.id),name,logo,altLogo:logo===fallback?fallback.replace('/500/','/500-dark/'):fallback,
    score:/^\d+$/.test(score)?String(score):null};
 });
 if(!pair.every(Boolean))return;
 const competitionId=raw.uid?.match(/~l:(\d+)/)?.[1];
 const slug=(raw.league||raw.leagues?.[0])?.slug;
 if(path==='soccer/all'&&typeof slug==='string'&&/^[a-z0-9._-]+$/.test(slug))path='soccer/'+slug;
 return {id:path+':'+raw.id,rawId:String(raw.id),feedDay,date,kind,competitionId,
   home:pair[0],away:pair[1],state:type.state,live:type.state==='in',completed:!!type.completed,
   detail:type.shortDetail||'',period:status.period,displayClock:status.displayClock||''};
}
export async function collectWeek(leagues,now=Date.now(),headers=new Map()){
 const days=Array.from({length:10},(_,i)=>new Date(now+(i-2)*day).toISOString().slice(0,10).replace(/-/g,''));
 const games=new Map(),jobs=[];
 for(const path of ['soccer/all','hockey/nhl'])for(const d of days)jobs.push([path,d]);
 for(const slug of leagues)jobs.push(['soccer/'+slug,days[2],true]);
 const deadline=Date.now()+65000;
 await pool(jobs,10,async([path,date,expand])=>{
   if(Date.now()>deadline)return;
   const res=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+path+'/scoreboard?dates='+date+'&limit=500',{signal:AbortSignal.timeout(5500)});
   if(!res.ok)return;
   const data=await res.json();
   if(expand){
     const league=data.leagues?.[0],calendar=league?.calendar;
     const allow=league?.calendarIsWhitelist&&calendar?.length&&calendar.every(x=>typeof x==='string')?
       new Set(calendar.map(d=>d.slice(0,10).replace(/-/g,''))):null;
     for(const d of days)if(d!==date&&(!allow||allow.has(d)))jobs.push([path,d]);
   }
   for(const event of data.events||[]){
     const e=eventRow(event,path,date);
     if(!e)continue;
     const key=e.kind+':'+e.rawId,old=games.get(key);
     if(!old||e.completed||!old.completed&&(e.live||!old.live&&path!=='soccer/all')){
       games.set(key,e);
       const c=event.competitions[0];
       headers.set(key,{id:e.rawId,league:{id:e.competitionId||(path!=='soccer/all'?data.leagues?.[0]?.id:null)},
         competitions:[{...c,id:c.id||e.rawId,date:e.date,status:c.status||event.status}]});
     }
   }
 });
 const rows=[...games.values()].sort((a,b)=>Math.abs(Date.parse(a.date)-now)-Math.abs(Date.parse(b.date)-now));
 writeFileSync('public/week.json',JSON.stringify({created:now,rows}));
 console.log('Startup schedule',rows.length);
 return rows;
}
// Only accept bounded raster inputs. If WebP encoding is unavailable, ship the source.
let canEncode=true;
async function thumbnail(bytes,mime){
 if(!canEncode||bytes.length<1200)return;
 return new Promise(resolve=>{
   const args=['-limit','memory','64MiB','-limit','map','96MiB','-limit','disk','0',
     '-limit','thread','1',mime.slice(6)+':-[0]','-thumbnail','72x72>','-strip','-quality','79','webp:-'];
   const child=execFile('convert',args,{encoding:'buffer',timeout:3000,maxBuffer:160000},(err,out)=>{
     if(err?.code==='ENOENT')canEncode=false;
     resolve(!err&&out.length>64&&out.length<bytes.length&&out.toString('ascii',8,12)==='WEBP'?out:null);
   });
   child.stdin.on('error',()=>{});
   child.stdin.end(bytes);
 });
}
export async function packImages(rows){
 const cyber=JSON.parse(readFileSync('public/esports.json')).flatMap(d=>d.rows);
 const ice=JSON.parse(readFileSync('public/khl.json')).rows.flatMap(r=>r.competitions[0].competitors);
 const links=[...new Set([...ice,...cyber.flatMap(r=>[r.home,r.away]),...rows.flatMap(r=>[r.home,r.away])].map(t=>t.logo).filter(Boolean))];
 const images=new Map(),stop=Date.now()+65000;
 await pool(links,12,async key=>{
   if(Date.now()>stop)return;
   const u=new URL(key);
   if(u.protocol!=='https:'||!['a.espncdn.com','images.cybersport.ru','thumbs.webcaster.pro'].includes(u.hostname))return;
   const url=u.hostname==='a.espncdn.com'?'https://a.espncdn.com/combiner/i?img='+u.pathname+'&w=88&h=88':key;
   const r=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'});
   const mime=r.headers.get('content-type')?.split(';')[0];
   if(!r.ok||!/^image\/(png|webp|jpeg|avif)$/.test(mime)||+r.headers.get('content-length')>180000)return;
   const bytes=Buffer.from(await r.arrayBuffer());
   if(bytes.length<120||bytes.length>180000)return;
   const small=await thumbnail(bytes,mime);
   if(!small&&bytes.length>48000)return;
   images.set(key,'data:'+(small?'image/webp':mime)+';base64,'+(small||bytes).toString('base64'));
 });
 // Keep the first response small and preserve match priority regardless of network order.
 const packs=[{}];
 let size=0,count=0;
 for(const key of links){
   const value=images.get(key);
   if(!value)continue;
   if(size+value.length>2900000){
     if(packs.length>=4)break;
     packs.push({});size=0;
   }
   packs.at(-1)[key]=value;
   size+=value.length;count++;
 }
 if(packs.length>1)packs[0].more=packs.length-1;
 packs.forEach((pack,i)=>writeFileSync('public/crests'+(i||'')+'.json',JSON.stringify(pack)));
 console.log('Packed crests',count,'of',links.length,'in',packs.length,'packs');
}
export function publishDocuments(){
 const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 for(const [name,text] of [['privacy',policy],['consent',agreement]]){
  const [title,...lines]=text.split('\n');
  writeFileSync('public/'+name+'.html',`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)} · Агент Прогноз</title><style>body{background:#12121a;color:#eee;font:17px/1.6 system-ui;margin:4vh auto;max-width:680px;padding:20px;white-space:pre-line}h1{font-size:1.55em;line-height:1.2;color:#ffd9a7}</style><h1>${escape(title)}</h1>${escape(lines.join('\n'))}</html>`);
 }
}
