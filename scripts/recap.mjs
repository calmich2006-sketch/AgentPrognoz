// Collect final scores only. The scheduler grades immutable pre-match picks.
import {regulation} from '../tgcloud/lib/results.js';

const day=86400000;
function finalEvent(kind,e){
  const c=e.competitions?.[0],status=c?.status||e.status;
  const kick=Date.parse(c?.date||e.date);
  if(!Number.isFinite(kick)||!e.id||!status?.type?.completed||status.type.state!=='post'||
    /CANCEL|POSTPON|VOID|ABANDON|AWARD/.test(status.type.name))return;
  const ids=['home','away'].map(k=>{
    const t=c.competitors?.find(t=>t.homeAway===k);
    return String(t?.team?.id||t?.id||'');
  });
  if(!ids[0]||!ids[1]||ids[0]===ids[1])return;
  const score=regulation(kind,{...c,status});
  if(!score)return;
  const stats=(status.period<=2&&kind==='football')?ids.map(id=>{
    const t=c.competitors.find(x=>String(x.team?.id||x.id)===id);
    return ['wonCorners','shotsOnTarget','yellowCards'].map(name=>{
      const s=t.statistics?.find(s=>s.name===name);
      const value=s?.value??s?.displayValue;
      return /^\d+$/.test(String(value))?Number(value):null;
    });
  }):null;
  return {kind,id:String(e.id),kick,ids,score,stats};
}

export function collectFinals(feeds,now,finals={}){
  for(const [kind,events] of feeds)for(const e of events){
    const game=finalEvent(kind,e);
    if(game&&game.kick<now&&game.kick>=now-3*day)
      finals[kind+':'+game.id]=[game.kick,game.ids,game.score,game.stats];
  }
  return finals;
}

export async function collectRecap(leagues,now=Date.now(),finals={}){
  const date=i=>new Date(now-i*day).toISOString().slice(0,10).replace(/-/g,'');
  const jobs=[];
  for(let i=0;i<4;i++){
    jobs.push(['football','soccer/all',date(i)]);
    jobs.push(['hockey','hockey/nhl',date(i)]);
  }
  // The site scoreboard accepts individual dates, but rejects ranges
  // for some competitions. Keep each day's response independent.
  for(const slug of leagues)for(let i=0;i<4;i++)jobs.push(['football','soccer/'+slug,date(i)]);
  const feeds=new Array(jobs.length);
  let index=0,failed=0;
  async function worker(){
    while(index<jobs.length){
      const pos=index++,[kind,path,dates]=jobs[pos];
      try{
        const res=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+path+'/scoreboard?dates='+dates+'&limit=500',
          {signal:AbortSignal.timeout(8500)});
        if(!res.ok)throw Error('Scoreboard '+res.status);
        const data=await res.json();
        if(!Array.isArray(data.events))throw Error('No events');
        feeds[pos]=[kind,data.events];
      }catch{failed++}
    }
  }
  await Promise.all(Array.from({length:6},worker));
  const rows=collectFinals(feeds.filter(Boolean),now,finals);
  console.log('Final scores',Object.keys(rows).length,'unavailable feeds',failed);
  return rows;
}
