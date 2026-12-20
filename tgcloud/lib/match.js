import { cache, fetch } from 'sdk';
import { predictions, prices, recentRates } from './forecast.js';
import { matchDay } from './esports.js';
import { seriesReport } from './series.js';
import { epl, stats, khl, cyber } from './snapshots.js';

// An event ID identifies the match. The date only locates a fallback feed. The server verifies the
// fixture, score and markets, and never accepts client-supplied probabilities.
export function fromSummary(data,kind,rawId,now){
  const header=data?.header,c=header?.competitions?.[0],status=c?.status,type=status?.type;
  if(String(header?.id)!==rawId||String(c?.id)!==rawId||type?.state!=='pre'||
     type.completed||/CANCEL|POSTPON|ABANDON|SUSPEND|DELAY/i.test(type.name))return null;
  const kick=Date.parse(c.date);
  if(!Number.isFinite(kick)||kick>now+8*86400000||kick<=now)return null;
  const side=role=>{
    const t=c.competitors?.find(row=>row.homeAway===role);
    const id=t?.team?.id||t?.id;
    if(!id)return null;
    return {id:String(id),name:'{'+role+'}',score:Number(t.score)||0,
      record:t.record?.[0]?.summary||t.records?.[0]?.summary||t.record?.summary,form:t.form};
  };
  const home=side('home'),away=side('away');
  if(!home||!away||home.id===away.id)return null;
  const e={kind,rawId,home,away,date:c.date,competitionId:header.league?.id};
  e.rates=header.rates||recentRates(data,e);
  const odds=[data.pickcenter,data.odds,c.odds].filter(Array.isArray).flat().slice(0,20);
  e.prices=prices({odds},e);
  const picks=predictions(e,epl,stats).map(({label,dec,estimated,reason,key,line,family,direction,probability,score})=>({label,dec,estimated,reason,key,line,family,direction,probability,score}));
  return picks.length===2?{picks,evidence:!!(e.rates?.length||home.record&&away.record||e.prices.length>=2||picks.some(p=>/ из \d+/.test(p.reason))),live:false,kick,home:home.id,away:away.id}:null;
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
