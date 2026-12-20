import {writeFileSync,readFileSync} from 'node:fs';
import {schedule,khlPage} from '../tgcloud/lib/khl.js';

export async function updateKhl(){
  const pages=[],now=Date.now();
  // Pages run backwards from the last announced fixture.
  for(let page=1;page<=64;page+=4){
    const batch=await Promise.all([0,1,2,3].map(async i=>{
      for(let attempt=0;attempt<2;attempt++){
        try{
          const r=await fetch(khlPage(page+i),{signal:AbortSignal.timeout(6000)});
          if(r.ok){const list=await r.json();if(Array.isArray(list))return [page+i,list]}
        }catch{}
      }
      return null;
    }));
    pages.push(...batch.filter(Boolean));
    if(!pages.length||batch.some(p=>p&&(!p[1].length||p[1].some(v=>v.event?.start_at<now-35*86400000))))break;
  }
  const result=schedule(pages,now),path='public/khl.json';
  if(!result.rows.length){
    console.warn('KHL unavailable, retaining dated snapshot');
    return;
  }
  const old=JSON.parse(readFileSync(path,'utf8'));
  const keys=new Set(result.rows.map(r=>r.id));
  for(const row of old.rows)if(!keys.has(row.id)&&Math.abs(Date.parse(row.competitions[0].date)-now)<8*86400000)
    result.rows.push(row);
  writeFileSync(path,JSON.stringify(result));
  console.log('KHL fixtures',result.rows.length);
}
