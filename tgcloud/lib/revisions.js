// Compare only reports produced before the same kickoff. The original
// purchase payload stays a receipt, independent of the current selection.
export function sameFixture(a,b){
 return !!a?.home&&!!a.away&&a.kick===b?.kick&&String(a.home)===String(b.home)&&
   String(a.away)===String(b.away)&&a.format===b.format&&a.discipline===b.discipline;
}

function useful(old,fresh){
  if(!sameFixture(old,fresh)||old.live||fresh.live||fresh.picks?.length!==2)return false;
  if(!fresh.picks.every(p=>p.family&&p.reason&&p.label&&Number.isFinite(p.dec)&&p.dec>1&&p.probability>0&&p.probability<1))return false;
  // Never downgrade to a generic or less complete report when a feed fails.
  if((old.evidence&&!fresh.evidence)||(old.inputs||0)>(fresh.inputs||0))return false;
  return JSON.stringify(old.picks)!==JSON.stringify(fresh.picks)||old.inputs!==fresh.inputs;
}

// One SQL statement archives the previous versions. The following update is
// conditional on those exact versions still being current and ungraded.
async function replace(db,rows,now,clock){
 if(!rows.length)return 0;
 const where=[],args={':now':now};
 for(const [i,{prior}] of rows.entries()){
   args[':k'+i]=prior.key;args[':t'+i]=prior.made;args[':s'+i]=prior.kick;
   where.push('(key=:k'+i+' AND made=:t'+i+' AND kick=:s'+i+')');
 }
 const eligible='kick>:now AND verdict IS NULL AND ('+where.join(' OR ')+')';
 await db.run(`INSERT INTO forecastHistory(key,event,kick,made,report)
   SELECT key||'@'||made,key,kick,made,report FROM archive WHERE ${eligible}
   ON CONFLICT(key) DO NOTHING`,args);
 const times=[],reports=[];
 for(const [i,{next}] of rows.entries()){
   args[':m'+i]=next.made;args[':r'+i]=JSON.stringify(next.report);
   times.push('WHEN :k'+i+' THEN :m'+i);reports.push('WHEN :k'+i+' THEN :r'+i);
 }
 args[':now']=Math.max(now,clock());
 const result=await db.run(`UPDATE archive SET made=CASE key ${times.join(' ')} END,
    report=CASE key ${reports.join(' ')} END
    WHERE ${eligible} AND EXISTS(SELECT 1 FROM forecastHistory h
      WHERE h.key=archive.key||'@'||archive.made AND h.report=archive.report)`,args);
 return result.rowsAffected;
}

export async function syncForecasts(db,now,sealed=[],clock=Date.now){
 const summary={calculated:0,added:0,updated:0,kept:0,changedSelections:0};
 const valid=sealed.filter(({key,made,report:r})=>/^(football|hockey|esports):\d+$/.test(key)&&
   r?.home&&r.away&&r.home!==r.away&&!r.live&&r.picks?.length===2&&Number.isSafeInteger(made)&&
   made>0&&made<=now&&made<r.kick&&r.kick>now-3*86400000&&r.kick<=now+8*86400000);
 summary.calculated=valid.length;
 for(let start=0;start<valid.length;start+=12){
   const page=valid.slice(start,start+12),args={};
   const names=page.map(({key},i)=>{args[':id'+i]=key;return ':id'+i});
   const old=await db.all('SELECT key,kick,made,verdict,report FROM archive WHERE key IN ('+names.join(',')+')',args);
   const existing=new Map(old.map(r=>[r.key,r]));
   const params={},entries=[],updates=[];
   for(const [i,next] of page.entries()){
     const {key,made,report}=next,prior=existing.get(key);
     if(!prior){
       params[':k'+i]=key;params[':m'+i]=made;params[':t'+i]=report.kick;params[':r'+i]=JSON.stringify(report);
       entries.push('(:k'+i+',:m'+i+',:t'+i+',:r'+i+')');
       continue;
     }
     if(prior.verdict!=null||prior.kick<=now||prior.kick!==report.kick||prior.made>=made)continue;
     try{
       const previous=JSON.parse(prior.report);
       if(!useful(previous,report))continue;
       const labels=r=>r.picks.map(p=>p.label).sort().join('|');
       updates.push({prior,next,changed:labels(previous)!==labels(report)});
     }catch{ /* Unreadable prior record: preserve it for review. */ }
   }
   if(entries.length){
     const result=await db.run('INSERT INTO archive(key,made,kick,report) VALUES '+entries.join(',')+' ON CONFLICT(key) DO NOTHING',params);
     summary.added+=result.rowsAffected;
   }
   const updated=await replace(db,updates,Math.max(now,clock()),clock);
   summary.updated+=updated;
   if(updated===updates.length)summary.changedSelections+=updates.filter(u=>u.changed).length;
 }
 summary.kept=summary.calculated-summary.updated-summary.added;
 return summary;
}
