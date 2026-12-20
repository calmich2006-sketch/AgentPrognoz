import { cache, fetch } from 'sdk';
import { prepare } from './prepare.js';
import { matchDay } from './esports.js';
import { seriesReport } from './series.js';
import { epl, stats, khl, cyber } from './snapshots.js';

export function fromSummary(data,kind,rawId,now){
  return prepare(data,kind,rawId,now,epl,stats);
}

export async function makeForecast(kind,rawId,date){
  if(kind==='esports'){
    const now=Date.now(),kick=Date.parse(date);
    if(!(kick>now&&kick<=now+8*86400000))return null;
    const day=matchDay(kick),feed=await cache.get('cyber:'+day)||cyber.find(f=>f.day===day);
    const game=feed?.rows.find(e=>e.rawId===rawId&&Date.parse(e.date)===kick);
    return seriesReport(game,now);
  }
  if(kind==='hockey'&&/^98\d{6,8}$/.test(rawId)){
    const header=(await cache.get('khl')||khl).rows.find(h=>h.id===rawId);
    return fromSummary({header},kind,rawId,Date.now());
  }
  const path=kind==='football'?'soccer/all':'hockey/nhl';
  for(const host of ['site.api.espn.com','site.web.api.espn.com']){
    try{
      const response=await fetch('https://'+host+'/apis/site/v2/sports/'+path+'/summary?event='+rawId);
      if(!response.ok)continue;
      const result=fromSummary(await response.json(),kind,rawId,Date.now());
      if(result)return result;
    }catch{ /* Try the alternate ESPN feed before reporting unavailability. */ }
  }
  // Some competitions supply a scoreboard but no individual match summary.
  const kick=Date.parse(date);
  if(!Number.isFinite(kick)||Math.abs(kick-Date.now())>8*86400000)return null;
  const day=new Date(kick).toISOString().slice(0,10).replace(/-/g,'');
  try{
    const response=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+path+'/scoreboard?dates='+day+'&limit=500');
    if(!response.ok)return null;
    const event=(await response.json()).events?.find(row=>String(row.id)===rawId);
    if(!event)return null;
    const id=event.uid?.match(/~l:(\d+)/)?.[1];
    return fromSummary({header:{...event,league:{id}}},kind,rawId,Date.now());
  }catch{return null}
}
