import {db,tasks,cache} from 'sdk';
import {sealed} from '../lib/snapshots.js';
import {syncForecasts} from '../lib/revisions.js';

export default async function(input){
 const build='forecast-rollout:'+(sealed[0]?.made||0);
 if(!input?.force&&await cache.get(build))return;
 const now=Date.now();
 const future=sealed.filter(v=>v.report.kick>now);
 const summary=await syncForecasts(db,now,future);
 const keys=new Set(future.map(r=>r.key));
 let last='',outside=0;
 const missing=[];
 for(;;){
   const rows=await db.all('SELECT key FROM archive WHERE verdict IS NULL AND kick>:now AND key>:last ORDER BY key LIMIT 80',
     {':now':now,':last':last});
   for(const r of rows)if(!keys.has(r.key)){outside++;missing.push(r.key)}
   if(rows.length<80)break;
   last=rows.at(-1).key;
 }
 if(missing.length)await tasks.enqueue('capture',{kind:'review',keys:missing});
 await cache.set(build,true,{ttl:86400});
 console.log('Prematch refresh',JSON.stringify({...summary,outside}));
 return {...summary,outside};
}
