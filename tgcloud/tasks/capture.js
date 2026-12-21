import {seriesReport,seriesVerdict} from '../lib/series.js';
import {collectDay,matchDay} from '../lib/esports.js';
import {cache,db,fetch,tasks} from 'sdk';
import {freshKhl} from '../lib/khl.js';
import {refreshArchive,grade} from '../lib/recap.js';
import {leagues,finals,khl,cyber,sealed} from '../lib/snapshots.js';
import {dispatch} from '../lib/dispatch.js';
import {syncForecasts} from '../lib/revisions.js';
import {fromSummary,makeForecast} from '../lib/match.js';
import {publish} from '../lib/records.js';
import {outcome} from '../lib/results.js';

const root='https://site.api.espn.com/apis/site/v2/sports/';
const paths={football:'soccer/all',hockey:'hockey/nhl'};
const chunk=6;
function compact(event){
  const c=event.competitions[0];
  const competitors=c.competitors.map(t=>({homeAway:t.homeAway,id:t.team?.id||t.id,score:t.score,
    venue:t.records?.find(r=>r.type===t.homeAway||t.homeAway==='away'&&r.type==='road')?.summary,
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
    await cache.set(prefix+i,JSON.parse(JSON.stringify(games.slice(i,i+chunk))),{ttl:1800});
  await tasks.enqueue('capture',{kind,prefix,offset:0,size:games.length});
}

async function collectKhl(){
  const prev=await cache.get('khl');
  const current=await freshKhl(fetch,prev?.created===khl.created?prev:khl);
  await cache.set('khl',JSON.parse(JSON.stringify(current)),{ttl:3600});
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
    await publish(key,fromSummary({header},kind,String(header.id),Date.now()));
    return;
  }
  const row=await db.get('SELECT report,kick,made FROM archive WHERE key=:key AND made<kick AND verdict IS NULL',{':key':key});
  const actual=Date.parse(c.date);
  if(!row||actual>Date.now()||grade(row,actual,()=>true)!==true)return;
  const report=JSON.parse(row.report);
  let verdict=outcome(report,kind,c);
  if(verdict===null&&kind==='football'&&report.picks.some(p=>['corners','yellow','sot'].includes(p.family))){
    const reply=await fetch(root+paths[kind]+'/summary?event='+header.id);
    if(reply.ok){
      const summary=await reply.json();
      if(String(summary.header?.id)===header.id)verdict=outcome(report,kind,c,summary.boxscore?.teams);
    }
  }
  if(verdict!==null)await db.run('UPDATE archive SET verdict=:verdict,kick=:actual WHERE key=:key AND kick=:kick AND verdict IS NULL',
    {':key':key,':kick':row.kick,':verdict':verdict,':actual':actual});
}

export default async function(input){
  if(!input?.kind){
    const jobs=[{kind:'recap'}];
    const now=Date.now(),offset=[0,-1,1,0,-1,-2][Math.floor(now/600000)%6];
    const day=new Date(now+offset*86400000).toISOString().slice(0,10).replace(/-/g,'');
    for(const kind of Object.keys(paths))jobs.push({kind,day});
    // ESPN groups fixtures by Eastern day, which often differs from UTC.
    const current=new Date(now-5*3600000).toISOString().slice(0,10).replace(/-/g,'');
    if(current!==day)for(const kind of Object.keys(paths))jobs.push({kind,day:current});
    // ESPN's global board omits some competitions. Cover each extra
    // league regularly, including late kickoffs across day boundaries.
    const stamp=i=>new Date(now+i*86400000).toISOString().slice(0,10).replace(/-/g,'');
    const dates=[stamp(0),stamp(-1),stamp(1),stamp(-2)];
    for(let i=Math.floor(now/600000)%12;i<leagues.length;i+=12)
      jobs.push({kind:'football',slug:leagues[i],day:dates});
    jobs.push({kind:'khl'});
    for(const i of [-1,0,1])jobs.push({kind:'esports',day:matchDay(now,i)});
    return dispatch(tasks,jobs);
  }
  if(input.kind==='dispatch')return dispatch(tasks,input.jobs);
  if(input.kind==='review'){
    const keys=input.keys;
    if(keys.length>3)await tasks.enqueue('capture',{kind:'review',keys:keys.slice(3)});
    for(const key of keys.slice(0,3)){
      const row=await db.get('SELECT kick FROM archive WHERE key=:key AND kick>:now AND verdict IS NULL',
        {':key':key,':now':Date.now()});
      if(!row)continue;
      try{
        const [sport,id]=key.split(':');
        const report=await makeForecast(sport,id,new Date(row.kick).toISOString());
        const made=Date.now();
        if(report&&report.kick===row.kick&&report.kick>made)
          await syncForecasts(db,made,[{key,made,report}]);
      }catch(err){console.warn('Missing fixture refresh deferred',key,String(err))}
    }
    return;
  }
  const {kind,day,prefix,offset,size}=input;
  if(kind==='recap')return refreshArchive(db,cache,Date.now(),{khl,cyber,finals,sealed});
  if(kind==='esports'){
    const feed=await collectDay(fetch,day,Date.now());
    const prior=new Map((cyber.find(d=>d.day===day)?.rows||[]).map(r=>[r.rawId,r]));
    for(const e of feed.rows){
      const pre=prior.get(e.rawId);
      if(!pre?.mapForm||e.state!=='pre'||e.discipline!==pre.discipline||
         e.home.id!==pre.home.id||e.away.id!==pre.away.id||e.date!==pre.date)continue;
      e.mapForm=pre.mapForm;
      e.offer=!!seriesReport(e,Date.now());
    }
    try{await cache.set('cyber:'+day,feed,{ttl:3600})}catch(e){console.warn('Using individual series batches',e.type)}
    const rows=await db.all('SELECT key,kick,verdict FROM archive WHERE key LIKE :prefix AND kick>=:start',
      {':prefix':'esports:%',':start':Date.now()-3*86400000});
    const saved=new Map(rows.map(row=>[row.key,row]));
    const work=feed.rows.filter(e=>{
      const row=saved.get('esports:'+e.rawId);
      return e.completed?row&&row.verdict==null:e.offer&&row?.kick!==Date.parse(e.date);
    });
    const jobs=[];
    for(let i=0;i<work.length;i+=6)
      jobs.push({kind:'series',day,games:work.slice(i,i+6).map(({logo,...e})=>({
        ...e,prices:e.prices.slice(0,12),home:{...e.home,logo:''},away:{...e.away,logo:''}
      }))});
    return dispatch(tasks,jobs);
  }
  if(kind==='series'){
    for(const game of input.games||[]){
      const key='esports:'+game.rawId;
      if(!game.completed){await publish(key,seriesReport(game,Date.now()));continue}
      const row=await db.get('SELECT report,kick,made FROM archive WHERE key=:key AND made<kick AND verdict IS NULL',{':key':key});
      if(!row)continue;
      const actual=Date.parse(game.date);
      const verdict=grade(row,actual,r=>seriesVerdict(r,game));
      if(verdict!==null)await db.run('UPDATE archive SET verdict=:v,kick=:actual WHERE key=:key AND kick=:kick AND verdict IS NULL',
        {':key':key,':kick':row.kick,':actual':actual,':v':verdict});
    }
    return;
  }
  if(kind==='khl')return collectKhl();
  if(!prefix)return collect(kind,day,input.slug);
  if(offset+chunk<size)await tasks.enqueue('capture',{kind,prefix,offset:offset+chunk,size});
  for(const header of await cache.get(prefix+offset)||[]){
    try{await processGame(kind,header)}catch(err){console.warn('Retry on next scoreboard',header.id,String(err))}
  }
}
