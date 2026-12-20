// Run after downloading the daily snapshots and before pushing to Telegram.
import { collectRecap } from './recap.mjs';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
const modules=['epl','stats'].map(name=>{
  const data=JSON.parse(readFileSync('public/'+name+'.json','utf8'));
  if(!data.created||!(data.events||data.leagues))throw Error('Missing data for '+name);
  return 'export const '+name+'='+JSON.stringify(data)+';\n';
});
// Use the same supplementary competitions as the in-app schedule.
const html=readFileSync('public/index.html','utf8');
const extra=html.slice(html.indexOf('// Additional competitions'),html.indexOf('])LEAGUES.push'));
const leagues=[...new Set([...Array.from(html.matchAll(/sport:'football',path:'soccer\/([^']+)'/g),m=>m[1]),
  ...Array.from(extra.matchAll(/\['([^']+)',/g),m=>m[1])])];
if(leagues.length<50||leagues.some(s=>!/^[a-z0-9._-]+$/.test(s)))throw Error('Schedule league list');
modules.push('export const leagues='+JSON.stringify(leagues)+';\n');
const finals={};
if(process.argv.includes('--deploy')){
  // The public file contains finished games only. Preserve the previous
  // completed checks when a provider temporarily returns a partial feed.
  const path='public/recap.json',now=Date.now(),index=new Map();
  let prior=[];
  try{prior=JSON.parse(readFileSync(path,'utf8'))}catch{}
  const rows=await collectRecap(leagues,now,finals);
  for(const row of [...prior,...rows]){
    if(row.kick>now-3*86400000&&row.kick<now)index.set(row.key+'@'+row.kick,row);
  }
  writeFileSync(path,JSON.stringify([...index.values()]));

  for(const name of ['epl','stats'])unlinkSync('public/'+name+'.json');
}
modules.push('export const finals='+JSON.stringify(finals)+';\n');
writeFileSync('tgcloud/lib/snapshots.js',modules.join(''));
