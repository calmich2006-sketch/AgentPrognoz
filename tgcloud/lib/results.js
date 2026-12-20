// Only regulation time counts. Unknown data never becomes a loss.
function number(value){
  value=value?.value??value?.displayValue??value;
  return /^\d+$/.test(String(value))?Number(value):null;
}
function goals(side,kind,status){
  if(kind==='hockey'&&(status.period>3||/OT|SO/i.test(status.type.shortDetail||''))){
    const periods=[1,2,3].map(n=>number(side.linescores?.find(p=>p.period===n)?.value));
    return periods.includes(null)?null:periods.reduce((x,y)=>x+y,0);
  }
  if(kind==='football'&&(status.period>2||/EXTRA|PENAL|SHOOTOUT|AET/i.test(status.type.name+' '+status.type.shortDetail)))return null;
  return number(side.score);
}
// A full-time penalty shoot-out can follow 90 or 120 minutes.
// Use the timeline only if it reconciles with both final scores.
export function regulation(kind,comp){
  const teams=['home','away'].map(k=>comp.competitors?.find(t=>t.homeAway===k));
  if(teams.some(t=>!t))return null;
  const scores=teams.map(t=>goals(t,kind,comp.status));
  if(!scores.includes(null))return scores;
  if(kind!=='football'||!comp.details?.length)return null;
  const ids=teams.map(t=>String(t.team?.id||t.id));
  const all=[0,0],normal=[0,0];
  for(const d of comp.details){
    if(!d.scoringPlay||d.shootout)continue;
    const i=ids.indexOf(String(d.team?.id));
    const time=String(d.clock?.displayValue||'').match(/^(\d+)'/);
    if(i<0||!time||d.ownGoal)return null;
    all[i]++;
    if(+time[1]<=90)normal[i]++;
  }
  return all.every((n,i)=>n===number(teams[i].score))?normal:null;
}
export function outcome(report,kind,comp,box=[]){
  const status=comp?.status;
  if(!status?.type?.completed||status.type.state!=='post'||/CANCEL|ABANDON|VOID|POSTPON|AWARD/.test(status.type.name))return null;
  const teams=['home','away'].map(k=>comp.competitors?.find(t=>t.homeAway===k));
  if(teams.some((t,i)=>!t||String(t.team?.id||t.id)!==String(i?report.away:report.home)))return null;
  const score=regulation(kind,comp);
  if(!score)return null;
  const [a,b]=score;
  const result=report.picks.map(({family,key,line,direction})=>{
    if(family==='result'){
      return ({'home':a>b,'away':a<b,'draw':a===b,'1X':a>=b,'X2':b>=a,'12':a!==b,
        homeSpread:a+line>b,awaySpread:b+line>a})[key]??null;
    }
    if(family==='btts')return (key==='yes')===(a>0&&b>0);
    if(!Number.isFinite(line)||!direction)return null;
    let count=({total:a+b,home:a,away:b})[family];
    if(count===undefined){
      if(kind==='football'&&status.period>2)return null;
      const stat=({yellow:'yellowCards',corners:'wonCorners',sot:'shotsOnTarget'})[family];
      if(!stat)return null;
      const pair=teams.map(t=>{
        const extra=box.find(x=>String(x.team?.id)===String(t.team?.id||t.id));
        const field=rows=>rows?.find(x=>x.name===stat);
        const row=field(extra?.statistics)||field(t.statistics);
        return number(row?.value??row?.displayValue);
      });
      if(pair.includes(null))return null;
      count=pair[0]+pair[1];
    }
    return direction*(count-line)>0;
  });
  return result.includes(true)?1:result.length>0&&result.every(v=>v===false)?0:null;
}
// Recheck only the actual saved picks when a feed was delayed at full time.
export function confirmedResult(row,final){
  if(!final||row.kick!==final[0])return null;
  const [,ids,score,stats]=final;
  const kind=row.key.split(':')[0];
  const competitors=ids.map((id,i)=>({
    id,homeAway:i?'away':'home',score:score[i],
    statistics:['wonCorners','shotsOnTarget','yellowCards'].map((name,j)=>({name,value:stats?.[i]?.[j]}))
  }));
  return outcome(JSON.parse(row.report),kind,{
    competitors,status:{type:{completed:true,state:'post'},period:kind==='football'?2:3}
  });
}
// Earlier releases stored paid picks as display labels. Only recover a pick
// when the original pre-match label has an unambiguous settlement rule.
export function legacyPick(pick){
  if(pick.family)return pick;
  const label=pick.label||'';
  const base={...pick,reason:'Архивный прогноз. На момент выбора подробная статистика не сохранялась.'};
  const side=label.includes('{home}')?'home':label.includes('{away}')?'away':null;
  const direct={'Ничья':'draw','Без ничьей':'12','Не проиграет · {home}':'1X','Не проиграет · {away}':'X2',
    'Победа · {home}':'home','Победа · {away}':'away'}[label];
  if(direct)return {...base,family:'result',key:direct};
  if(/^Обе забьют · (да|нет)$/.test(label))return {...base,family:'btts',key:label.endsWith('да')?'yes':'no'};
  const line=Number(label.match(/([+-]?\d+,5)\)?$/)?.[1]?.replace(',','.'));
  if(!Number.isFinite(line))return null;
  if(side&&label.startsWith('Фора · '))return {...base,family:'result',key:side+'Spread',line};
  const family=side||({'Тотал':'total','Жёлтые карточки':'yellow','Угловые':'corners','Удары в створ':'sot'})[label.split(/ · | больше | меньше /)[0]];
  if(!family||!/ больше | меньше /.test(label))return null;
  return {...base,family,direction:label.includes(' больше ')?1:-1,line};
}
