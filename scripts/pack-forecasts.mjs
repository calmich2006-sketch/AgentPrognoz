// Run after downloading the daily snapshots and before pushing to Telegram.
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
writeFileSync('tgcloud/lib/snapshots.js',modules.join(''));
if(process.argv.includes('--deploy')){
  for(const name of ['epl','stats'])unlinkSync('public/'+name+'.json');
}
