import {confirmedResult,legacyPick,outcome} from './results.js';
import {seriesVerdict} from './series.js';

// A dated result can resolve a stored pair, never create one. Legacy
// purchases must have an independently recorded pre-kickoff timestamp.
export async function recoverPurchases(db,from,until){
  const legacy=await db.all(`SELECT key,payload,updated FROM unlocks
    WHERE updated>=:since AND updated<:end AND NOT EXISTS
    (SELECT 1 FROM archive a WHERE a.key=substr(unlocks.key,instr(unlocks.key,':')+1))
    ORDER BY updated ASC LIMIT 100`,{':since':from-9*86400000,':end':until});
  for(const row of legacy){
    const key=row.key.slice(row.key.indexOf(':')+1);
    let r;
    try{r=JSON.parse(row.payload)}catch{continue}
    if(!/^(football|hockey|esports):\d+$/.test(key)||r.live||r.kick<=row.updated||
      !(r.kick>=from&&r.kick<until)||r.picks?.length!==2||!r.home||!r.away)continue;
    r.picks=r.picks.map(legacyPick);
    if(r.picks.includes(null))continue;
    await db.run(`INSERT INTO archive(key,kick,made,report) VALUES(:key,:kick,:made,:report)
      ON CONFLICT(key) DO NOTHING`,{':key':key,':kick':r.kick,':made':row.updated,':report':JSON.stringify(r)});
  }
}
export async function resolveArchive(db,from,until,{finals={},khl,cyber=[]}={}){
  const hockey=new Map((khl?.rows||[]).map(h=>['hockey:'+h.id,h.competitions[0]]));
  const series=new Map(cyber.flatMap(d=>d.rows.map(e=>['esports:'+e.rawId,e])));
  let last='';
  for(;;){
    const rows=await db.all(`SELECT key,kick,report FROM archive WHERE made<kick AND verdict IS NULL
      AND kick>=:start AND kick<:end AND key>:last ORDER BY key LIMIT 25`,{':start':from,':end':until,':last':last});
    if(!rows.length)break;
    const args={},cases=[];
    for(const row of rows){
      const game=hockey.get(row.key),cyberGame=series.get(row.key);
      let verdict=null;
      try{
        const report=JSON.parse(row.report);
        if(report.live||report.picks?.length!==2)continue;
        if(cyberGame)verdict=seriesVerdict(report,cyberGame);
        else if(game&&Date.parse(game.date)===row.kick)verdict=outcome(report,'hockey',game);
        else if(finals[row.key])verdict=confirmedResult(row,finals[row.key]);
      }catch{continue}
      if(verdict!==1&&verdict!==0)continue;
      const i=cases.length;
      cases.push('WHEN key=:k'+i+' AND kick=:t'+i+' THEN '+verdict);
      args[':k'+i]=row.key;args[':t'+i]=row.kick;
    }
    if(cases.length)await db.run('UPDATE archive SET verdict=CASE '+cases.join(' ')+' ELSE verdict END WHERE verdict IS NULL AND made<kick AND key IN ('+
      cases.map((_,i)=>':k'+i).join(',')+')',args);
    last=rows.at(-1).key;
    if(rows.length<25)break;
  }
}
export async function refreshArchive(db,cache,now,snapshots){
  const from=now-3*86400000;
  try{
    if(await cache?.get('archive-ready:'+Math.floor(now/120000)))return;
    await recoverPurchases(db,from,now);
    await resolveArchive(db,from,now,snapshots);
    await cache?.set('archive-ready:'+Math.floor(now/120000),true,{ttl:120});
  }catch(e){console.warn('Archive refresh deferred',String(e))}
}
