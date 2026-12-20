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

export function completeStats(final,id,{header,boxscore}){
  const [kick,ids,,stats]=final,c=header?.competitions?.[0];
  if(String(header?.id)!==id||!stats||Date.parse(c?.date)!==kick||!c.status?.type?.completed||
     c.status.type.state!=='post'||(c.status.period??(c.status.type.name==='STATUS_FULL_TIME'?2:null))!==2)return false;
  const before=stats.flat().filter(x=>x==null).length;
  ids.forEach((team,i)=>{
    const rows=boxscore?.teams?.find(t=>String(t.team?.id)===team)?.statistics;
    ['wonCorners','shotsOnTarget','yellowCards'].forEach((name,j)=>{
      const s=rows?.find(x=>x.name===name),n=s?.value??s?.displayValue;
      if(stats[i][j]==null&&/^\d+$/.test(String(n)))stats[i][j]=Number(n);
    });
  });
  return stats.flat().filter(x=>x==null).length<before;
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
  const missing=Object.entries(rows).filter(([key,[, , ,stats]])=>key.startsWith('football:')&&stats?.flat().includes(null));
  let i=0,filled=0;
  const deadline=Date.now()+45000;
  async function fill(){
    while(i<missing.length&&Date.now()<deadline){
      const [key,final]=missing[i++],id=key.split(':')[1];
      try{
        const resp=await fetch('https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event='+id,{signal:AbortSignal.timeout(4500)});
        if(resp.ok&&completeStats(final,id,await resp.json()))filled++;
      }catch{ /* Try again from the scheduled live feed. */ }
    }
  }
  await Promise.all(Array.from({length:6},fill));
  console.log('Additional final statistics',filled,'of',missing.length);

  console.log('Final scores',Object.keys(rows).length,'unavailable feeds',failed);
  return rows;
}
