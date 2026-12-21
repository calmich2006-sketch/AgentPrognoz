import {sameFixture,syncForecasts} from '../lib/revisions.js';
import {refreshArchive} from '../lib/recap.js';
import {finals,khl as iceSnapshot,cyber,sealed} from '../lib/snapshots.js';
import {publicCalendar} from '../lib/esports.js';
import {allowed,accept,version,policy,agreement} from '../lib/privacy.js';
import { newInvoice, checkInvoice } from '../lib/payments.js';
import { balanceSQL, postOperation } from '../lib/wallet.js';
import { api, cache, db, EndpointError } from 'sdk';
import { publish } from '../lib/records.js';
import { makeForecast } from '../lib/match.js';

function check(ok) {
  if (!ok) throw new EndpointError('Некорректные данные профиля');
}

function label(value, limit = 160) {
  check(typeof value === 'string' && value.length <= limit && !/[<>\x00-\x1f]/.test(value));
  return value;
}

function team(t) {
  check(t?.name);
  const logo = url => typeof url === 'string' && /^https:\/\/[\w./%?&=+()-]{1,512}$/.test(url) ? url : '';
  return { name: label(t.name), id: label(String(t.id ?? ''), 40),
    logo: logo(t.logo), altLogo: logo(t.altLogo) };
}

function fixture(e) {
  check(['football','hockey','esports'].includes(e?.kind) && Number.isFinite(Date.parse(e.date)));
  check(/^\d{1,20}$/.test(String(e.rawId)) && /^[\w./-]+:\d+$/.test(e.id));
  return { id: label(e.id), rawId: String(e.rawId), kind: e.kind,
    date: new Date(e.date).toISOString(), league: label(e.league), country: label(e.country || ''),
    flag: label(e.flag || ''), home: team(e.home), away: team(e.away), prices: [], snapshot: true };
}

// A series ends as soon as the remaining attempts cannot change the result,
// or after the first unequal pair in sudden death.
function outcome(shots) {
  check(Array.isArray(shots) && shots.length === 2 && shots.every(a => Array.isArray(a) && a.length <= 500));
  let a = 0, b = 0, result = 0;
  const count = shots[0].length + shots[1].length;
  for (let i = 0; i < count; i++) {
    const goal = shots[i % 2][Math.floor(i / 2)];
    check(!result && typeof goal === 'boolean');
    if (goal) i % 2 ? b++ : a++;
    const x = Math.ceil((i+1)/2), y = Math.floor((i+1)/2);
    if (x <= 5 && (a > b+5-y || b > a+5-x) || x === y && x >= 5) result = Math.sign(a-b);
  }
  check(result);
  return { ':a': a, ':b': b, ':delta': result > 0 ? 10 : -20 };
}

// The server clock defines midnight in Moscow. A stale request cannot move
// the date backwards, and concurrent opens compete for the same owner row.
async function dailyReward(owner, now) {
  const day = Math.floor((now + 3 * 3600000) / 86400000);
  for (let attempt = 0; attempt < 8; attempt++) {
    const result = await db.run(`
      INSERT INTO rewards(owner,color,day,points)
      VALUES(:id,'#' || hex(randomblob(3)),:day,20)
      ON CONFLICT(owner) DO UPDATE SET day=excluded.day, points=rewards.points+20
      WHERE rewards.day < excluded.day
      ON CONFLICT(color) DO NOTHING`, {...owner, ':day':day});
    const row = await db.get('SELECT color,points FROM rewards WHERE owner=:id', owner);
    if (row) return {...row, awarded:result.rowsAffected === 1 ? 20 : 0};
    // A new account rolled a color already assigned to somebody else.
  }
  throw new EndpointError('Не удалось назначить цвет. Повторите вход.');
}

const unlockCost=120;

async function forecast(input,user,owner,now){
  const {kind,rawId,buy=false}=input;
  check(['football','hockey','esports'].includes(kind)&&typeof rawId==='string'&&/^[1-9]\d{0,19}$/.test(rawId));
  check(typeof buy==='boolean');
  const event=kind+':'+rawId;
  const params={...owner,':key':user.id+':'+event};
  const get=()=>db.get(`SELECT ${balanceSQL} AS balance,u.payload
    FROM accounts a LEFT JOIN unlocks u ON u.owner=a.owner AND u.key=:key WHERE a.owner=:id`,params);
  let row=await get();
  check(row);
  const result=(status,report,paid=0)=>({authenticated:true,user,status,kind,rawId,
    balance:row.balance,cost:unlockCost,paid,report});
  if(input.live)return result('unavailable');
  const read=()=>db.get('SELECT report,verdict,kick,made FROM archive WHERE key=:key AND made<kick',{':key':event});
  let archive=await read();
  // First access may precede the scheduled rollout. Only use the server's
  // own signed-in fixture lookup, never a report supplied by the device.
  if(!input.completed&&(!archive||archive.verdict==null&&archive.kick>now)){
    const candidate=sealed.find(s=>s.key===event&&s.report.kick>now&&s.made>(archive?.made||0));
    if(candidate){
      await syncForecasts(db,now,[candidate]);
      archive=await read();
    }
  }
  if(archive&&archive.verdict!=null&&archive.kick<=now)
    return result('settled',JSON.parse(archive.report));
  const saved=row.payload?JSON.parse(row.payload):null;
  if(input.completed||saved?.live)return result('unavailable');
  const covers=`EXISTS(SELECT 1 FROM operations WHERE owner=:id AND delta IN (-200,-400) AND begins<=:kick AND ends>:kick)`;
  const hasDay=async kick=>Number.isFinite(kick)&&(await db.get('SELECT '+covers+' AS ok',{...owner,':kick':kick})).ok;
  if(!saved&&!buy&&!await hasDay(archive?.kick||Date.parse(input.date)))return result('locked');
  const kick=archive?.kick||saved?.kick;
  if(kick&&kick<=now)return result('unavailable');
  if(saved&&saved.kick>Date.now()){
    const current=archive&&JSON.parse(archive.report);
    if(current&&sameFixture(saved,current)&&current.picks?.length===2)return result('open',current);
    if(saved.picks.every(p=>p.reason))return result('open',saved);
  }
  if(!saved&&row.balance<unlockCost&&!await hasDay(kick||Date.parse(input.date)))return result('insufficient');

  let report=archive?JSON.parse(archive.report):null;
  if(!report){
    const pre=await makeForecast(kind,rawId,input.date);
    if(pre&&!pre.live&&pre.kick>Date.now())report=await publish(event,pre);
  }
  if(!report||report.live||report.kick<=Date.now())return result('unavailable');
  if(saved||await hasDay(report.kick))return result('open',report);
  if(!buy)return result('locked');
  let favorite=null;
  if(input.item){
    favorite=fixture(input.item);
    check(favorite.kind===kind&&favorite.rawId===rawId);
    favorite.date=new Date(report.kick).toISOString();
  }
  // Price and entitlement are checked together even when another device buys a day.
  const change=await db.run(`INSERT INTO unlocks(key,owner,cost,purchased,updated,payload)
    SELECT :key,:id,:price,:now,:now,:payload WHERE ${balanceSQL}>=:price AND NOT ${covers}
    ON CONFLICT(key) DO NOTHING`,
    {...params,':price':unlockCost,':now':now,':kick':report.kick,':payload':JSON.stringify(report)});
  if(change.rowsAffected===1&&favorite){
    await db.run("INSERT INTO favorites(key,owner,category,payload,added) VALUES(:key,:id,'match',:data,:now) ON CONFLICT(key) DO NOTHING",
      {...owner,':key':user.id+':match:'+event,':data':JSON.stringify(favorite),':now':now});
  }
  row=await get();
  if(!row.payload)return await hasDay(report.kick)?result('open',report):result('insufficient');
  const receipt=JSON.parse(row.payload);
  return result('open',sameFixture(receipt,report)?report:receipt,change.rowsAffected===1?unlockCost:0);
}

async function operation(input,user,now){
  let key,delta,begins=0,ends=0;
  {
    const {day,start,end}=input;
    check(typeof day==='string'&&/^\d{8}$/.test(day)&&Number.isSafeInteger(start)&&Number.isSafeInteger(end));
    const utc=Date.UTC(+day.slice(0,4),+day.slice(4,6)-1,+day.slice(6));
    check(new Date(utc).toISOString().slice(0,10).replace(/-/g,'')===day);
    check(start%900000===0&&Math.abs(start-utc)<=14*3600000&&[23,24,25].includes((end-start)/3600000));
    check(end>now&&start<now+7*86400000);
    key=user.id+':day:'+day;
    begins=start;ends=end;delta=-400;
  }
  const result=await postOperation(db,user.id,key,delta,now,begins,ends);
  return {authenticated:true,user,...result};
}

export default async function (input, ctx) {
  const u = ctx?.initData?.user;
  if (!Number.isSafeInteger(u?.id) || u.id < 1) return {authenticated:false};
  const user = { id:u.id, first_name:u.first_name, last_name:u.last_name,
    username:u.username, photo_url:u.photo_url, language_code:u.language_code };
  const owner = { ':id': u.id };
  const { action = 'load' } = input || {};
  if(action==='documents')return {authenticated:true,user:{id:u.id},version,policy,agreement};
  if(action==='consent'){
    check(input.version===version&&input.accepted===true);
    await accept(db,u.id,'app');
    return {authenticated:true,user:{id:u.id},accepted:true};
  }
  if(!await allowed(db,u.id))return {authenticated:true,user:{id:u.id},consentRequired:true,version,policy,agreement};
  const now = Date.now();
  const midnight=Math.floor((now+10800000)/86400000)*86400000-10800000;
  const window={...owner,':from':midnight,':until':midnight+86400000};
  const today='FROM games WHERE owner=:id AND started>=:from AND started<:until';
  async function attempts(){
    const {used}=await db.get('SELECT count(*) AS used '+today,window);
    return {left:Math.max(0,3-used),reset:window[':until']};
  }
  if(action==='invoice'){
    const order=await newInvoice(db,u.id,input.amount);
    const url=await api.createInvoiceLink(order.params);
    return {authenticated:true,user,url,order:order.key};
  }
  if(action==='checkInvoice')return {authenticated:true,user,...await checkInvoice(db,u.id,input.order)};
  if (action==='day')return operation(input,user,now);
  if (action==='results'){
    await refreshArchive(db,cache,now,{finals,khl:iceSnapshot,cyber,sealed});
    const rows=[];
    for(;;){
      const page=await db.all('SELECT key,kick,verdict FROM archive WHERE made<kick AND kick BETWEEN :from AND :now AND key>:last ORDER BY key LIMIT 80',
        {':from':now-3*86400000,':now':now,':last':rows.at(-1)?.key||''});
      if(!page.length)break;
      rows.push(...page);
      if(page.length<80)break;
    }
    return {authenticated:true,user,results:rows};
  }
  if(action==='feeds'){
    let khl;
    try{khl=await cache.get('khl')}catch{}
    const esports=await Promise.all([-1,0,1].map(async i=>{
      const day=new Date(now+10800000+i*86400000).toISOString().slice(0,10);
      try{return await cache.get('cyber:'+day)}catch{return null}
    }));
    return {authenticated:true,user,khl,esports:esports.filter(Boolean).map(publicCalendar)};
  }
  if (action === 'forecast') return forecast(input,user,owner,now);
  if (action === 'load') {
    await db.run("INSERT INTO accounts(owner,identity,theme,preferences) VALUES(:id,:info,'dark','{}') ON CONFLICT(owner) DO UPDATE SET identity=excluded.identity WHERE identity<>excluded.identity",
      {...owner, ':info':JSON.stringify(user)});
  } else if (action === 'theme') {
    check(['light','dark'].includes(input.theme));
    await db.run('UPDATE accounts SET theme=:theme WHERE owner=:id', {...owner, ':theme':input.theme});
  } else if (action === 'filters') {
    const {kind,status,sort,country,league} = input.filters;
    check(['','football','hockey','esports'].includes(kind) && ['','live','next','pre'].includes(status) && ['','asc','desc','league'].includes(sort));
    const prefs = {kind,status,sort,country:label(country),league:label(league)};
    await db.run('UPDATE accounts SET preferences=:p WHERE owner=:id', {...owner, ':p':JSON.stringify(prefs)});
  } else if (action === 'clear') {
    await db.run("DELETE FROM favorites WHERE owner=:id AND category='match'", owner);
    await db.run("INSERT OR REPLACE INTO favorites(key,owner,category,payload,added) VALUES(:key,:id,'hidden','*',:now)",
      {...owner,':key':u.id+':hide:*',':now':now});
  } else if (action === 'favorite') {
    const {category, enabled, item} = input;
    check(['team','match'].includes(category) && typeof enabled === 'boolean');
    const data = category === 'team' ? team(item) : fixture(item);
    const key = u.id + ':' + category + ':' + (category === 'team' ? data.name : data.kind + ':' + data.rawId);
    const params = {...owner, ':key':key};
    if(category==='match'&&!enabled){
      const event=data.kind+':'+data.rawId;
      await db.run("INSERT OR REPLACE INTO favorites(key,owner,category,payload,added) VALUES(:key,:id,'hidden',:event,:now)",
        {...owner,':key':u.id+':hide:'+event,':event':event,':now':now});
    }
    if (enabled) {
      await db.run('INSERT INTO favorites(key,owner,category,payload,added) VALUES(:key,:id,:cat,:data,:now) ON CONFLICT(key) DO NOTHING',
        {...params, ':cat':category, ':data':JSON.stringify(data), ':now':now});
    } else await db.run('DELETE FROM favorites WHERE owner=:id AND key=:key', params);
  } else if (['start','finish','abandon'].includes(action)) {
    check(typeof input.game === 'string' && /^[a-f0-9-]{36}$/.test(input.game));
    const params = {...owner, ':key':u.id + ':' + input.game};
    if (action === 'start') {
      check([input.team,input.rival].every(v => Number.isInteger(v) && v >= 0 && v < 48) && input.team !== input.rival);
      // Reserve a loss on the server before the pitch opens. Even a killed
      // WebView with no network at exit cannot refund this attempt.
      const inserted=await db.run(`INSERT INTO games(key,owner,team,rival,started,finished,delta)
        SELECT :key,:id,:team,:rival,:now,:now,-20 WHERE (SELECT count(*) ${today})<3
        ON CONFLICT(key) DO NOTHING`,
        {...params,...window,':team':input.team,':rival':input.rival,':now':now});
      return {authenticated:true,user,started:inserted.rowsAffected===1,attempts:await attempts()};
    }
    const open='WHERE owner=:id AND key=:key AND scored IS NULL AND conceded IS NULL';
    if(action==='abandon'){
      await db.run('UPDATE games SET finished=:now,conceded=0,delta=-20 '+open,{...params,':now':now});
    }else{
      await db.run('UPDATE games SET finished=:now,scored=:a,conceded=:b,delta=:delta '+open+
        ' AND started<=:earliest AND started>=:limit',
        {...params,...outcome(input.shots),':now':now,':earliest':now-8000,':limit':now-3600000});
      check(await db.get('SELECT delta FROM games WHERE owner=:id AND key=:key AND scored IS NOT NULL',params));
    }
  } else check(action === 'history');

  const offset = action === 'history' ? input.offset : 0;
  check(Number.isSafeInteger(offset) && offset >= 0);
  const history = await db.all('SELECT team,rival,finished,scored,conceded,delta FROM games WHERE owner=:id AND finished IS NOT NULL ORDER BY finished DESC,key DESC LIMIT 20 OFFSET :offset',
    {...owner, ':offset':offset});
  if (action === 'history') return {authenticated:true,user,history};
  const account = await db.get('SELECT theme,preferences FROM accounts WHERE owner=:id', owner);
  const rows = await db.all('SELECT category,payload,added FROM favorites WHERE owner=:id ORDER BY added DESC', owner);
  const items = category => rows.filter(r => r.category === category).map(r => JSON.parse(r.payload));
  const reward = action === 'load'
    ? await dailyReward(owner, now)
    : await db.get('SELECT color,points FROM rewards WHERE owner=:id', owner);
  const stats = await db.get(`SELECT count(*) AS played,${balanceSQL} AS balance,
    coalesce(sum(delta>0),0) AS wins,coalesce(sum(scored),0) AS goals
    FROM games WHERE owner=:id AND finished IS NOT NULL`, owner);
  const passes=await db.all('SELECT begins,ends,added FROM operations WHERE owner=:id AND delta IN (-200,-400) AND ends>:since',
    {...owner,':since':now-3*86400000});
  const orders=await db.all('SELECT key,purchased FROM unlocks WHERE owner=:id ORDER BY purchased DESC',owner);
  const owned=Object.fromEntries(orders.map(r=>[r.key.slice(String(u.id).length+1),r.purchased]));
  const hidden=Object.fromEntries(rows.filter(r=>r.category==='hidden').map(r=>[r.payload,r.added]));
  return {attempts:await attempts(),passes,owned,hidden,color:reward?.color, awarded:reward?.awarded || 0,
    authenticated:true, user, id:user.id, firstName:user.first_name, username:user.username,
    languageCode:user.language_code, theme:account.theme, filters:JSON.parse(account.preferences),
    saved:items('match'), teams:items('team'),
    stats, history};
}
