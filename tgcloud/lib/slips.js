import {confirmedResult} from './results.js';

const dayMs=86400000;
export const moscowDay=ms=>new Date(ms+10800000).toISOString().slice(0,10).replace(/-/g,'');

// Freeze up to four doubles per Moscow day, without using a fixture twice.
// Only candidates with team evidence and a verifiable pre-game timestamp qualify.
export async function freeze(db,now=Date.now()){
  const day=moscowDay(now),end=Math.floor((now+10800000)/dayMs+1)*dayMs-10800000;
  const prior=await db.all('SELECT firstKey,secondKey FROM slips WHERE day=:day',{':day':day});
  if(prior.length>=4)return;
  const used=new Set(prior.flatMap(r=>[r.firstKey,r.secondKey]));
  const rows=await db.all(`SELECT key,report,kick FROM archive WHERE made<=:now AND made<kick
     AND kick>:start AND kick<:end AND verdict IS NULL ORDER BY kick,key LIMIT 400`,
     {':now':now,':start':now+300000,':end':end});
  const candidates=[];
  for(const row of rows){
    if(used.has(row.key))continue;
    const {picks,home,away,live,kick,evidence}=JSON.parse(row.report);
    if(!evidence||live||kick!==row.kick||!home||!away)continue;
    const pick=picks.filter(p=>p.dec>1.5&&p.probability>=.56&&p.probability<1&&p.family)
      .sort((a,b)=>b.score-a.score)[0];
    if(pick)candidates.push({...row,score:pick.score??pick.probability,leg:JSON.stringify({home,away,picks:[pick]})});
  }
  candidates.sort((a,b)=>b.score-a.score||a.kick-b.kick);
  for(let i=prior.length;i<4&&candidates.length>=2;i++){
    const [a,b]=candidates.splice(0,2);
    const made=Date.now();
    if(made>=Math.min(a.kick,b.kick)||moscowDay(made)!==day)return;
    await db.run(`INSERT INTO slips(key,day,made,firstKey,secondKey,firstKick,secondKick,legA,legB)
      SELECT :key,:day,:made,:x,:y,:kx,:ky,:a,:b WHERE NOT EXISTS
      (SELECT 1 FROM slips WHERE day=:day AND (firstKey IN (:x,:y) OR secondKey IN (:x,:y)))
      ON CONFLICT(key) DO NOTHING`,{':key':day+':'+i,':day':day,':made':made,':x':a.key,':y':b.key,
      ':kx':a.kick,':ky':b.kick,':a':a.leg,':b':b.leg});
  }
}

export async function gradeSlips(db,now,grade){
  const rows=await db.all(`SELECT * FROM slips WHERE made<firstKick AND made<secondKick
    AND made>:since AND (a IS NULL OR b IS NULL)`,{':since':now-7*dayMs});
  for(const row of rows){
    for(const [field,key,kick,report] of [['a',row.firstKey,row.firstKick,row.legA],['b',row.secondKey,row.secondKick,row.legB]]){
      if(row[field]!=null||kick>=now)continue;
      const result=await grade({key,kick,report});
      if(result===0||result===1)await db.run('UPDATE slips SET '+field+'=:v WHERE key=:key AND '+field+' IS NULL',
        {':v':result,':key':row.key});
    }
  }
}

export async function refreshSlips(db,now,finals){
  await freeze(db,now);
  await gradeSlips(db,now,row=>confirmedResult(row,finals[row.key]));
}
