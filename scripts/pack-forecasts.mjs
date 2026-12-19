// Run after downloading the daily snapshots and before pushing to Telegram.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
const modules=['epl','stats'].map(name=>{
  const data=JSON.parse(readFileSync('public/'+name+'.json','utf8'));
  if(!data.created||!(data.events||data.leagues))throw Error('Missing data for '+name);
  return 'export const '+name+'='+JSON.stringify(data)+';\n';
});
writeFileSync('tgcloud/lib/snapshots.js',modules.join(''));
if(process.argv.includes('--deploy')){
  for(const name of ['epl','stats'])unlinkSync('public/'+name+'.json');
}
