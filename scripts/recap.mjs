// Separate historical check for fixtures with no pre-match publication.
// Only previous fixtures feed the model. Never write these picks to archive.
import {predictions} from '../tgcloud/lib/forecast.js';
import {regulation,outcome} from '../tgcloud/lib/results.js';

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

export function replay({kind,id,kick,ids},history){
  // Use only match identity and kickoff, deliberately ignoring current
  // form, odds, standings, match statistics and final scores.
  const sides=ids.map((team,i)=>{
    const prior=(history.get(kind+':'+team)||[]).filter(g=>g.id!==id&&g.kick<kick-6*3600000&&g.kick>=kick-28*day).slice(-5);
    const form=prior.map(g=>g.gf>g.ga?'W':g.gf<g.ga?'L':'D').join('');
    const wins=form.split('W').length-1,draws=form.split('D').length-1,losses=prior.length-wins-draws;
    const record=kind==='football'?[wins,draws,losses]:[wins,losses,draws];
    return {name:i?'{away}':'{home}',id:team,form,record:record.join('-'),prior};
  });
  const [home,away]=sides;
  const mean=(team,field)=>team.prior.reduce((s,g)=>s+Math.min(g[field],kind==='football'?5:8),0)/team.prior.length;
  const rates=sides.every(s=>s.prior.length>=3)?
    [(mean(home,'gf')+mean(away,'ga'))/2,(mean(away,'gf')+mean(home,'ga'))/2]:null;
  const picks=predictions({kind,home,away,date:new Date(kick).toISOString(),prices:[],rates});
  return {picks,home:ids[0],away:ids[1],samples:sides.map(s=>s.prior.length)};
}

export function buildRecap(feeds,now,finals={}){
  const games=new Map(),history=new Map(),rows=[];
  for(const [kind,events] of feeds)for(const e of events){
    const game=finalEvent(kind,e);
    if(game&&game.kick<now)games.set(kind+':'+game.id,game);
  }
  for(const game of [...games.values()].sort((a,b)=>a.kick-b.kick)){
    const {kind,id,kick,ids,score}=game;
    if(kick>=now-3*day){
      // Keep regulation scores separate from the historical simulation.
      // These independently confirm any ungraded pre-kickoff archive rows.
      finals[kind+':'+id]=[kick,ids,score,game.stats];
      const report=replay(game,history);
      const c={status:{type:{completed:true,state:'post'},period:kind==='football'?2:3},
        competitors:ids.map((team,i)=>({homeAway:i?'away':'home',id:team,score:score[i]}))};
      const verdict=outcome(report,kind,c);
      if(verdict!==null&&report.picks.length===2)rows.push({key:kind+':'+id,kick,ids,verdict,
        labels:report.picks.map(p=>p.label),samples:report.samples});
    }
    ids.forEach((team,i)=>{
      const key=kind+':'+team;
      if(!history.has(key))history.set(key,[]);
      history.get(key).push({id,kick,gf:score[i],ga:score[1-i]});
    });
  }
  return rows;
}

export async function collectRecap(leagues,now=Date.now(),finals={}){
  const date=i=>new Date(now-i*day).toISOString().slice(0,10).replace(/-/g,'');
  const jobs=[];
  for(let i=0;i<33;i++){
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
  const rows=buildRecap(feeds.filter(Boolean),now,finals);
  console.log('Historical checks',rows.length,'unavailable feeds',failed);
  return rows;
}
