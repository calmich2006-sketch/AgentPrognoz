export const khlPage=page=>'https://khl.api.webcaster.pro/api/khl_mobile/events_v2.json?page='+page;
const day=86400000;
export function khlHeader(e){
  if(!/^\d{6,8}$/.test(e?.khl_id)||!e.team_a?.khl_id||!e.team_b?.khl_id||!Number.isFinite(e.start_at))return null;
  const state=({not_yet_started:'pre',in_progress:'in',finished:'post'})[e.game_state_key];
  if(!state)return null;
  const id='98'+e.khl_id;
  const scores=/^\d+\s*:\s*\d+$/.test(e.score)?String(e.score).split(/\s*:\s*/):[];
  const competitors=[e.team_a,e.team_b].map((t,i)=>({
    id:'k'+t.khl_id,name:t.name,logo:t.image,homeAway:i?'away':'home',score:scores[i]??null,
    linescores:['first_period','second_period','third_period'].flatMap((key,j)=>{
      const value=e.scores?.[key];
      return /^\d+:\d+$/.test(value)?[{period:j+1,value:Number(value.split(':')[i])}]:[];
    })
  }));
  if(state==='in'&&!scores.length&&e.period>0&&e.period<=3){
    for(const t of competitors)if(t.linescores.length===+e.period&&t.linescores.every((s,i)=>s.period===i+1))
      t.score=String(t.linescores.reduce((n,s)=>n+s.value,0));
  }
  // Use only the first three periods for settlement, including overtime games.
  const status={period:state==='post'?4:e.period,type:{state,completed:state==='post'}};
  return {id,league:{id:'khl'},competitions:[{id,date:new Date(e.start_at).toISOString(),status,competitors}]};
}
export function schedule(pages,now){
  const events=new Map(),history=new Map(),rows=[];
  for(const [page,list] of pages)for(const {event} of list){
    const header=khlHeader(event);
    if(header)events.set(header.id,{header,kick:event.start_at,page});
  }
  let nearest=Infinity,center=1;
  for(const {header,kick,page} of [...events.values()].sort((a,b)=>a.kick-b.kick)){
    const c=header.competitions[0];
    const sides=c.competitors.map(t=>{
      if(!history.has(t.id))history.set(t.id,[]);
      return history.get(t.id);
    });
    if(Math.abs(now-kick)<nearest){nearest=Math.abs(now-kick);center=page}
    if(kick>=now-3*day&&kick<=now+8*day){
      if(sides.every(s=>s.length>=3)){
        const avg=(s,j)=>s.reduce((v,r,i)=>v+.86**i*Math.min(8,r[j]),0)/s.reduce((v,_,i)=>v+.86**i,0);
        header.rates=sides.map((s,i)=>(avg(s,0)+avg(sides[1-i],1))/2);
        sides.forEach((s,i)=>c.competitors[i].record={summary:[1,-1,0].map(n=>s.filter(([a,b])=>Math.sign(a-b)===n).length).join('-')});
      }
      rows.push(header);
    }
    if(kick<now&&c.status.type.completed&&c.competitors.every(t=>t.linescores.length===3)){
      const score=c.competitors.map(t=>t.linescores.reduce((n,x)=>n+x.value,0));
      sides.forEach((s,i)=>{s.unshift([score[i],score[1-i]]);s.length=Math.min(10,s.length)});
    }
  }
  return {center,rows,created:now};
}

export async function freshKhl(fetch,base){
  const index=new Map(base.rows.map(r=>[r.id,r]));
  await Promise.all([-1,0,1].map(async offset=>{
    const page=base.center+offset;
    if(page<1)return;
    try{
      const response=await fetch(khlPage(page));
      if(!response.ok)return;
      for(const {event} of await response.json()){
        const next=khlHeader(event),prev=index.get(next?.id);
        if(!prev)continue;
        const a=prev.competitions[0],b=next.competitions[0];
        if(a.status.type.completed||a.status.type.state==='in'&&b.status.type.state==='pre')continue;
        if(!a.competitors.every((t,i)=>t.id===b.competitors[i].id))continue;
        b.competitors.forEach((t,i)=>{
          t.record=a.competitors[i].record;
          if(t.score==null&&a.status.type.state==='in'&&b.status.type.state==='in')t.score=a.competitors[i].score;
        });
        index.set(next.id,{...next,rates:prev.rates});
      }
    }catch(error){console.warn('KHL refresh',page,String(error))}
  }));
  return {...base,rows:[...index.values()]};
}
