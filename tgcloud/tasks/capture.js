import {cache,db,fetch,tasks} from 'sdk';
import {freshKhl} from '../lib/khl.js';
import {refreshSlips,gradeSlips} from '../lib/slips.js';
import {leagues,finals,khl} from '../lib/snapshots.js';
import {fromSummary} from '../lib/match.js';
import {publish} from '../lib/records.js';
import {confirmedResult,outcome,legacyPick} from '../lib/results.js';

const root='https://site.api.espn.com/apis/site/v2/sports/';
const paths={football:'soccer/all',hockey:'hockey/nhl'};
const chunk=6;
function compact(event){
  const c=event.competitions[0];
  const competitors=c.competitors.map(t=>({homeAway:t.homeAway,id:t.team?.id||t.id,score:t.score,
    record:t.records?.[0],form:t.form,linescores:t.linescores,
    statistics:t.statistics?.filter(s=>['yellowCards','shotsOnTarget','wonCorners'].includes(s.name))}));
  const odds=(Array.isArray(c.odds)?c.odds:[]).filter(Boolean).slice(0,2).map(o=>{
    const row={provider:{name:o.provider?.name},suspended:o.suspended,isLive:o.isLive,regulationOnly:o.regulationOnly};
    for(const market of ['pointSpread','moneyline','total']){
      row[market]={};
      for(const k of ['home','away','draw','over','under']){
        const field=o[market]?.[k],v=field?.current||field?.close;
        if(v)row[market][k]={current:{odds:v.odds,line:v.line,suspended:v.suspended}};
      }
    }
    return row;
  });
  return {id:event.id,league:{id:event.uid?.match(/~l:(\d+)/)?.[1]},
    competitions:[{id:c.id,date:c.date||event.date,status:c.status||event.status,competitors,odds,
      details:c.status?.period>2?c.details?.map(({team,scoringPlay,shootout,clock,ownGoal})=>
        ({team:{id:team?.id},scoringPlay,shootout,clock,ownGoal})):undefined}]};
}

async function collect(kind,day,slug){
  const path=slug?'soccer/'+slug:paths[kind];
  const days=Array.isArray(day)?day:[day];
  const events=[];
  for(const date of days){
    try{
      const response=await fetch(root+path+'/scoreboard?dates='+date+'&limit=500');
      if(!response.ok)throw Error('Scoreboard '+response.status);
      const data=await response.json();
      if(Array.isArray(data.events))events.push(...data.events);
    }catch(error){
      console.warn('Scoreboard unavailable',path,date,String(error));
    }
  }
  if(!events?.length)return;
  const now=Date.now();
  const rows=await db.all('SELECT key,kick,verdict FROM archive WHERE kick BETWEEN :start AND :end',
    {':start':now-4*86400000,':end':now+4*86400000});
  const index=new Map(rows.map(r=>[r.key,r]));
  // Import actual legacy purchases only. Do not generate picks from past scores.
  const legacy=slug?[]:await db.all('SELECT key,payload,updated FROM unlocks WHERE updated>=:cutoff AND updated<:now ORDER BY updated ASC LIMIT 500',
    {':cutoff':now-9*86400000,':now':now});
  const candidates=new Set((events||[]).map(e=>kind+':'+e.id));
  for(const item of legacy){
    const key=item.key.slice(item.key.indexOf(':')+1);
    if(!candidates.has(key)||index.has(key))continue;
    const saved=JSON.parse(item.payload);
    if(saved.live||!Number.isFinite(saved.kick)||saved.kick<=item.updated||saved.picks?.length!==2)continue;
    saved.picks=saved.picks.map(legacyPick);
    if(saved.picks.includes(null))continue;
    await db.run('INSERT INTO archive(key,kick,made,report) VALUES(:key,:kick,:made,:report) ON CONFLICT(key) DO NOTHING',
      {':key':key,':kick':saved.kick,':made':item.updated,':report':JSON.stringify(saved)});
    index.set(key,{kick:saved.kick,verdict:null});
  }
  await checkLegs(kind,events);
  const games=(events||[]).filter(event=>{
    const c=event.competitions?.[0],status=c?.status||event.status;
    if(!c?.competitors?.length||!status)return false;
    const row=index.get(kind+':'+event.id);
    if(status.type?.completed)return row&&row.verdict==null;
    const kick=Date.parse(c.date||event.date);
    return status.type?.state==='pre'&&kick>now&&kick!==row?.kick;
  }).map(compact);
  if(!games.length)return;
  const prefix=kind+':'+(slug||'all')+':'+days[0]+':'+now+':';
  for(let i=0;i<games.length;i+=chunk)
    await cache.set(prefix+i,games.slice(i,i+chunk),{ttl:1800});
  await tasks.enqueue('capture',{kind,prefix,offset:0,size:games.length});
}

// An archive card can win on its other pick. Check selected legs independently.
async function checkLegs(kind,events){
  const final=new Map();
  for(const event of events){
    const c=event.competitions?.[0];
    if((c?.status||event.status)?.type?.completed)
      final.set(kind+':'+event.id,{...c,status:c.status||event.status,date:c.date||event.date});
  }
  if(!final.size)return;
  await gradeSlips(db,Date.now(),async row=>{
    const comp=final.get(row.key);
    if(!comp||Date.parse(comp.date)!==row.kick)return null;
    const report=JSON.parse(row.report),v=outcome(report,kind,comp);
    if(v!==null||!['corners','yellow','sot'].includes(report.picks[0].family))return v;
    try{
      const id=row.key.split(':')[1],r=await fetch(root+paths.football+'/summary?event='+id);
      if(r.ok){
        const data=await r.json();
        if(String(data.header?.id)===id)return outcome(report,kind,comp,data.boxscore?.teams);
      }
    }catch{}
    return null;
  });
}
async function collectKhl(){
  const prev=await cache.get('khl');
  const current=await freshKhl(fetch,prev?.created===khl.created?prev:khl);
  await cache.set('khl',current,{ttl:3600});
  await checkLegs('hockey',current.rows);
  const now=Date.now();
  const existing=await db.all('SELECT key,kick,verdict FROM archive WHERE key LIKE :prefix AND kick>:from',
    {':prefix':'hockey:98%',':from':now-4*86400000});
  const index=new Map(existing.map(r=>[r.key,r]));
  const games=current.rows.filter(header=>{
    const c=header.competitions[0],kick=Date.parse(c.date),saved=index.get('hockey:'+header.id);
    return c.status.type.completed?saved&&saved.verdict==null:c.status.type.state==='pre'&&kick>now&&kick!==saved?.kick;
  });
  const prefix='khl:'+now+':';
  for(let i=0;i<games.length;i+=chunk)await cache.set(prefix+i,games.slice(i,i+chunk),{ttl:1800});
  if(games.length)await tasks.enqueue('capture',{kind:'hockey',prefix,offset:0,size:games.length});
}

async function processGame(kind,header){
  const c=header.competitions[0],key=kind+':'+header.id;
  if(!c.status.type.completed){
    await publish(key,fromSummary({header},kind,header.id,Date.now()));
    return;
  }
  const row=await db.get('SELECT report,kick FROM archive WHERE key=:key AND made<kick AND verdict IS NULL',{':key':key});
  if(!row||row.kick!==Date.parse(c.date))return;
  const report=JSON.parse(row.report);
  let verdict=outcome(report,kind,c);
  if(verdict===null&&kind==='football'&&report.picks.some(p=>['corners','yellow','sot'].includes(p.family))){
    const reply=await fetch(root+paths[kind]+'/summary?event='+header.id);
    if(reply.ok){
      const summary=await reply.json();
      if(String(summary.header?.id)===header.id)verdict=outcome(report,kind,c,summary.boxscore?.teams);
    }
  }
  if(verdict!==null)await db.run('UPDATE archive SET verdict=:verdict WHERE key=:key AND kick=:kick AND verdict IS NULL',
    {':key':key,':kick':row.kick,':verdict':verdict});
}

async function confirmPending(now){
  const rows=await db.all('SELECT key,kick FROM archive WHERE made<kick AND verdict IS NULL AND kick BETWEEN :from AND :now',
    {':from':now-3*86400000,':now':now});
  const candidates=rows.filter(r=>finals[r.key]?.[0]===r.kick);
  if(!candidates.length)return;
  // Rotate through unresolved markets so missing statistics cannot block the queue.
  const start=Math.floor(now/600000)*11%candidates.length;
  for(const {key,kick} of [...candidates.slice(start),...candidates.slice(0,start)].slice(0,11)){
    const row=await db.get('SELECT key,kick,report FROM archive WHERE key=:key AND verdict IS NULL',{':key':key});
    if(!row)continue;
    const verdict=confirmedResult(row,finals[key]);
    if(verdict!==null)await db.run('UPDATE archive SET verdict=:v WHERE key=:key AND kick=:kick AND verdict IS NULL',
      {':v':verdict,':key':key,':kick':kick});
  }
}

export default async function(input){
  if(!input?.kind){
    const now=Date.now(),offset=[0,-1,1,0,-1,-2][Math.floor(now/600000)%6];
    const day=new Date(now+offset*86400000).toISOString().slice(0,10).replace(/-/g,'');
    for(const kind of Object.keys(paths))await tasks.enqueue('capture',{kind,day});
    // ESPN groups fixtures by Eastern day, which often differs from UTC.
    const current=new Date(now-5*3600000).toISOString().slice(0,10).replace(/-/g,'');
    if(current!==day)for(const kind of Object.keys(paths))await tasks.enqueue('capture',{kind,day:current});
    // ESPN's global board omits some competitions. Cover each extra
    // league regularly, including late kickoffs across day boundaries.
    const stamp=i=>new Date(now+i*86400000).toISOString().slice(0,10).replace(/-/g,'');
    const dates=[stamp(0),stamp(-1),stamp(1),stamp(-2)];
    for(let i=Math.floor(now/600000)%12;i<leagues.length;i+=12)
      await tasks.enqueue('capture',{kind:'football',slug:leagues[i],day:dates});
    await tasks.enqueue('capture',{kind:'khl'});
    await tasks.enqueue('capture',{kind:'slips'});
    await confirmPending(now);
    return;
  }
  const {kind,day,prefix,offset,size}=input;
  if(kind==='khl')return collectKhl();
  if(kind==='slips')return refreshSlips(db,Date.now(),finals);
  if(!prefix)return collect(kind,day,input.slug);
  if(offset+chunk<size)await tasks.enqueue('capture',{kind,prefix,offset:offset+chunk,size});
  for(const header of await cache.get(prefix+offset)||[]){
    try{await processGame(kind,header)}catch(err){console.warn('Retry on next scoreboard',header.id,String(err))}
  }
}
