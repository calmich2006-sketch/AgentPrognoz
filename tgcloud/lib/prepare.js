import { predictions, prices, recentRates, adjustedRates, leagueMarkets } from './forecast.js';
// An event ID identifies the match. The date only locates a fallback feed. The server verifies the
// fixture, score and markets, and never accepts client-supplied probabilities.
export function prepare(data,kind,rawId,now,epl,stats){
  const header=data?.header,c=header?.competitions?.[0],status=c?.status,type=status?.type;
  if(String(header?.id)!==rawId||String(c?.id)!==rawId||type?.state!=='pre'||
     type.completed||/CANCEL|POSTPON|ABANDON|SUSPEND|DELAY/i.test(type.name))return null;
  const kick=Date.parse(c.date);
  if(!Number.isFinite(kick)||kick>now+8*86400000||kick<=now)return null;
  const side=role=>{
    const t=c.competitors?.find(row=>row.homeAway===role);
    const id=t?.team?.id||t?.id;
    if(!id)return null;
    const split=[t.records,t.record].filter(Array.isArray).flat().find(r=>r.type===role||role==='away'&&r.type==='road');
    return {venue:t.venue||split?.summary,id:String(id),name:'{'+role+'}',score:Number(t.score)||0,
      record:t.record?.[0]?.summary||t.records?.[0]?.summary||t.record?.summary,form:t.form};
  };
  const home=side('home'),away=side('away');
  if(!home||!away||home.id===away.id)return null;
  const e={kind,rawId,home,away,date:c.date,competitionId:header.league?.id};
  e.rates=header.rates||recentRates(data,e);
  const odds=[data.pickcenter,data.odds,c.odds].filter(Array.isArray).flat().slice(0,20);
  e.prices=prices({odds},e);
  const picks=predictions(e,epl,stats).map(({label,dec,estimated,reason,key,line,family,direction,probability,score})=>({label,dec,estimated,reason,key,line,family,direction,probability,score}));
  if(picks.length!==2)return null;
  if(header.formStats?.length===2&&kind==='hockey'){
    const [h,a]=header.formStats;
    const fmt=n=>n.toFixed(1).replace('.',',');
    picks[0].reason='В основное время «{home}» за последние '+h.n+' матчей забрасывает в среднем '+fmt(h.attack)+
      ' шайбы, «{away}» за '+a.n+' — '+fmt(a.attack)+'. Для хозяев больший вес получили недавние игры дома, для гостей — на выезде. '+picks[0].reason;
  }
  const inputs=[e.rates?.length,home.record&&away.record,home.form&&away.form,
    e.prices.length>=2,adjustedRates(e,stats),leagueMarkets(e,epl),picks.some(p=>/ из \d+/.test(p.reason))].filter(Boolean).length;
  return {picks,inputs,evidence:inputs>0,live:false,kick,home:home.id,away:away.id};
}

