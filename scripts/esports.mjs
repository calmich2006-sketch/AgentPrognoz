import {readFileSync,writeFileSync} from 'node:fs';
import {matchDay,collectDay} from '../tgcloud/lib/esports.js';

export async function updateEsports(fetcher=url=>fetch(url,{signal:AbortSignal.timeout(10000)}),now=Date.now()){
 const file='public/esports.json';
 let old=[];
 try{old=JSON.parse(readFileSync(file,'utf8'))}catch{}
 const calendar=[];
 for(let i=-1;i<8;i++){
   const day=matchDay(now,i);
   try{calendar.push(await collectDay(fetcher,day,now))}
   catch(error){
     console.warn('Esports unavailable',day,String(error));
     const prev=old.find(v=>v.day===day);
     if(prev)calendar.push(prev);
   }
 }
 if(calendar.length)writeFileSync(file,JSON.stringify(calendar));
 console.log('Esports fixtures',calendar.reduce((n,x)=>n+x.rows.length,0));
}
