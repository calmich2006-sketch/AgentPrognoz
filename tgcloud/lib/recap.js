import {confirmedResult,legacyPick,outcome} from './results.js';
import {seriesVerdict} from './series.js';

// A dated result can resolve a stored pair, never create one. Legacy
// purchases must have an independently recorded pre-kickoff timestamp.
export async function recoverPurchases(db,from,until){
  let last='';
  for(;;){
  const legacy=await db.all(`SELECT key,payload,updated FROM unlocks
    WHERE updated>=:since AND updated<:end AND NOT EXISTS
    (SELECT 1 FROM archive a WHERE a.key=substr(unlocks.key,instr(unlocks.key,':')+1))
    AND key>:last ORDER BY key LIMIT 40`,{':since':from-9*86400000,':end':until,':last':last});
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
  if(legacy.length<40)break;
  last=legacy.at(-1).key;
  }
}

// The build seals a second copy, independent of the task queue and purchases.
// Insert only missing keys. Existing predictions (including losses) always win.
export async function restoreSealed(db,now,sealed=[]){
 const valid=sealed.filter(({key,made,report:r})=>/^(football|hockey|esports):\d+$/.test(key)&&
   r?.home&&r.away&&r.home!==r.away&&!r.live&&r.picks?.length===2&&Number.isSafeInteger(made)&&
   made>0&&made<=now&&made<r.kick&&r.kick>now-3*86400000&&r.kick<=now+36*3600000);
 for(let start=0;start<valid.length;start+=10){
   const params={};
   const entries=valid.slice(start,start+10).map(({key,made,report},i)=>{
     params[':k'+i]=key;params[':m'+i]=made;params[':t'+i]=report.kick;params[':r'+i]=JSON.stringify(report);
     return '(:k'+i+',:m'+i+',:t'+i+',:r'+i+')';
   });
   await db.run('INSERT INTO archive(key,made,kick,report) VALUES '+entries.join(',')+' ON CONFLICT(key) DO NOTHING',params);
 }
}

// A corrected kickoff is valid only for the same provider event, participants,
// sport and original pre-match timestamp. Never modify the saved selection.
export function grade(row,actual,verify){
 if(!Number.isFinite(actual)||!(row.made<actual&&row.made<row.kick)||Math.abs(actual-row.kick)>10800000)return null;
 const report=JSON.parse(row.report);
 if(!report.home||!report.away||report.live||report.picks?.length!==2||report.kick!==row.kick)return null;
 return verify({...report,kick:actual});
}

export async function resolveArchive(db,from,until,{finals={},khl,cyber=[]}={}){
  const hockey=new Map((khl?.rows||[]).map(h=>['hockey:'+h.id,h.competitions[0]]));
  const series=new Map(cyber.flatMap(d=>d.rows.map(e=>['esports:'+e.rawId,e])));
  let last='';
  for(;;){
    const rows=await db.all(`SELECT key,kick,made,report FROM archive WHERE made<kick AND verdict IS NULL
      AND kick>=:start AND kick<:end AND key>:last ORDER BY key LIMIT 25`,{':start':from,':end':until,':last':last});
    if(!rows.length)break;
    const args={},cases=[],times=[];
    for(const row of rows){
      const game=hockey.get(row.key),cyberGame=series.get(row.key);
      const final=finals[row.key];
      const actual=cyberGame?Date.parse(cyberGame.date):game?Date.parse(game.date):final?.[0];
      if(!(actual<until))continue;
      let verdict=null;
      try{
        verdict=grade(row,actual,report=>{
          if(cyberGame)return seriesVerdict(report,cyberGame);
          if(game)return outcome(report,'hockey',game);
          return confirmedResult({...row,kick:actual},final);
        });
      }catch{continue}
      if(verdict!==1&&verdict!==0)continue;
      const i=cases.length;
      cases.push('WHEN key=:k'+i+' AND kick=:t'+i+' THEN '+verdict);
      times.push('WHEN key=:k'+i+' AND kick=:t'+i+' THEN :a'+i);
      args[':a'+i]=actual;
      args[':k'+i]=row.key;args[':t'+i]=row.kick;
    }
    if(cases.length)await db.run('UPDATE archive SET verdict=CASE '+cases.join(' ')+' ELSE verdict END, kick=CASE '+times.join(' ')+' ELSE kick END WHERE verdict IS NULL AND made<kick AND key IN ('+
      cases.map((_,i)=>':k'+i).join(',')+')',args);
    last=rows.at(-1).key;
    if(rows.length<25)break;
  }
}
export async function refreshArchive(db,cache,now,snapshots){
  const from=now-3*86400000;
  const ready='archive-v3:'+Math.floor(now/120000);
  try{if(await cache?.get(ready))return}catch{}
  let ok=true;
  const attempt=async fn=>{try{await fn()}catch(e){ok=false;console.warn('Archive refresh deferred',String(e))}};
  await attempt(()=>recoverPurchases(db,from,now));
  const sealed=snapshots.sealed||[];
  if(sealed.length)await attempt(async()=>{
    const k='sealed:'+sealed[0].made;
    let seen=false;
    try{seen=await cache?.get(k)}catch{}
    if(!seen){
      await restoreSealed(db,now,sealed);
      await cache?.set(k,true,{ttl:86400});
    }
  });
  await attempt(()=>resolveArchive(db,from,now,snapshots));
  if(ok)try{await cache?.set(ready,true,{ttl:120})}catch{}

}
