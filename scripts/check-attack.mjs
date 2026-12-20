// Run from the repository root with JSON lines from quant/check_attack.py.
// An optional previous forecast.js file provides a baseline on identical fixtures.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {predictions} from '../tgcloud/lib/forecast.js';
const cases=readFileSync(0,'utf8').trim().split('\n').map(line=>JSON.parse(line));
function compare(predict){
  let brier=0,loss=0,wins=0,hits=0,games=0;
  const clock=Date.now;
  try{
    for(const {score,fit,created,...input} of cases){
      Date.now=()=>Date.parse(created);
      const event={...input,kind:'football',competitionId:'check'};
      const picks=predict(event,null,{created,leagues:{check:{attack:fit}}});
      if(picks.length!==2)continue;
      games++;
      let won=false;
      for(const p of picks){
        const hit=p.test(...score);
        won||=hit;
        hits+=Number(hit);
        brier+=(p.probability-Number(hit))**2;
        loss-=Math.log(hit?p.probability:1-p.probability);
      }
      wins+=Number(won);
    }
  }finally{Date.now=clock}
  if(!games)throw Error('No validation matches');
  return {games,wins,hits,matchRate:wins/games,pickRate:hits/(2*games),brier:brier/(2*games),logLoss:loss/(2*games)};
}
if(process.argv[2])console.log('Previous',compare((await import(pathToFileURL(resolve(process.argv[2])))).predictions));
console.log('Current',compare(predictions));
