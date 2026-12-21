import {collectWeek,packImages,publishDocuments} from './startup.mjs';
import {publicCalendar} from '../tgcloud/lib/esports.js';
// Run after downloading the daily snapshots and before pushing to Telegram.
import { updateEsports } from './esports.mjs';
import { updateKhl } from './khl.mjs';
import { collectRecap } from './recap.mjs';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import {collectRecent} from './recent.mjs';
import {seal,addForm} from './seal.mjs';
const headers=new Map(),inputs={};
const modules=['epl','stats'].map(name=>{
  const data=JSON.parse(readFileSync('public/'+name+'.json','utf8'));
  inputs[name]=data;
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
let cyber;
if(process.argv.includes('--deploy')){
  publishDocuments();
  const [rows]=await Promise.all([collectWeek(leagues,Date.now(),headers),updateEsports(),updateKhl(),collectRecap(leagues,Date.now(),finals)]);
  cyber=JSON.parse(readFileSync('public/esports.json','utf8'));
  await Promise.all([packImages(rows),addForm(headers,Date.now()),collectRecent(headers,cyber,Date.now())]);
  for(const name of ['epl','stats'])unlinkSync('public/'+name+'.json');
}
cyber??=JSON.parse(readFileSync('public/esports.json','utf8'));
const sealed=process.argv.includes('--deploy')?seal(headers,JSON.parse(readFileSync('public/khl.json')),cyber,inputs):[];
modules.push('export const cyber='+JSON.stringify(cyber)+';\n');
if(process.argv.includes('--deploy'))writeFileSync('public/esports.json',JSON.stringify(cyber.map(publicCalendar)));
console.log('Sealed pre-match pairs',sealed.length);
modules.push('export const sealed='+JSON.stringify(sealed)+';\n');
modules.push('export const khl='+readFileSync('public/khl.json','utf8')+';\n');
modules.push('export const finals='+JSON.stringify(finals)+';\n');
writeFileSync('tgcloud/lib/snapshots.js',modules.join(''));
