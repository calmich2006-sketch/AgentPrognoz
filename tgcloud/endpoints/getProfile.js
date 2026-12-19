import { db, EndpointError } from 'sdk';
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
  const logo = url => typeof url === 'string' && /^https:\/\/[\w./%?&=+-]{1,512}$/.test(url) ? url : '';
  return { name: label(t.name), id: label(String(t.id ?? ''), 40),
    logo: logo(t.logo), altLogo: logo(t.altLogo) };
}

function fixture(e) {
  check(['football','hockey'].includes(e?.kind) && Number.isFinite(Date.parse(e.date)));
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
  return { ':a': a, ':b': b, ':delta': result > 0 ? 5 : -10 };
}

// The server clock defines midnight in Moscow. A stale request cannot move
// the date backwards, and concurrent opens compete for the same owner row.
async function dailyReward(owner, now) {
  const day = Math.floor((now + 3 * 3600000) / 86400000);
  for (let attempt = 0; attempt < 8; attempt++) {
    const result = await db.run(`
      INSERT INTO rewards(owner,color,day,points)
      VALUES(:id,'#' || hex(randomblob(3)),:day,10)
      ON CONFLICT(owner) DO UPDATE SET day=excluded.day, points=rewards.points+10
      WHERE rewards.day < excluded.day
      ON CONFLICT(color) DO NOTHING`, {...owner, ':day':day});
    const row = await db.get('SELECT color,points FROM rewards WHERE owner=:id', owner);
    if (row) return {...row, awarded:result.rowsAffected === 1 ? 10 : 0};
    // A new account rolled a color already assigned to somebody else.
  }
  throw new EndpointError('Не удалось назначить цвет. Повторите вход.');
}

// One fixed opening credit per account, including pre-existing accounts.
// All entries in this expression are server-owned. Never increment on login.
const openingCredit=100, unlockCost=50;
const balanceSQL=`(${openingCredit}
  + COALESCE((SELECT points FROM rewards WHERE owner=:id),0)
  + COALESCE((SELECT sum(delta) FROM games WHERE owner=:id AND finished IS NOT NULL),0)
  - COALESCE((SELECT sum(cost) FROM unlocks WHERE owner=:id),0))`;

async function forecast(input,user,owner,now){
  const {kind,rawId,buy=false}=input;
  check(['football','hockey'].includes(kind)&&typeof rawId==='string'&&/^[1-9]\d{0,19}$/.test(rawId));
  check(typeof buy==='boolean');
  const params={...owner,':key':user.id+':'+kind+':'+rawId};
  const get=()=>db.get(`SELECT ${balanceSQL} AS balance,u.payload,u.updated
    FROM accounts a LEFT JOIN unlocks u ON u.owner=a.owner AND u.key=:key WHERE a.owner=:id`,params);
  let row=await get();
  check(row);
  const result=(status,report,paid=0)=>({authenticated:true,user,status,kind,rawId,
    balance:row.balance,cost:unlockCost,paid,report});
  if(!row.payload&&!buy)return result('locked');
  if(!row.payload&&row.balance<unlockCost)return result('insufficient');
  const saved=row.payload?JSON.parse(row.payload):null;
  if(saved&&(input.live===undefined||input.live===saved.live)&&now-row.updated<(saved.live?20000:300000)&&(saved.live||now<saved.kick))
    return result('open',saved);

  // Fetch before committing. An unavailable game must never consume currency.
  const report=await makeForecast(kind,rawId,input.date);
  if(!report||typeof input.live==='boolean'&&input.live!==report.live){
    if(saved&&!saved.live&&now<saved.kick&&input.live!==true)return result('open',saved);
    return result('unavailable');
  }
  if(saved){
    await db.run(`UPDATE unlocks SET updated=:now,payload=:payload
      WHERE owner=:id AND key=:key AND updated<:now`,
      {...params,':now':now,':payload':JSON.stringify(report)});
    return result('open',report);
  }
  // Atomic across retries, simultaneous purchases and devices. The unique row
  // is the debit, so there is no separate balance update that could be lost.
  const change=await db.run(`INSERT INTO unlocks(key,owner,cost,purchased,updated,payload)
    SELECT :key,:id,:price,:now,:now,:payload WHERE ${balanceSQL}>=:price
    ON CONFLICT(key) DO NOTHING`,
    {...params,':price':unlockCost,':now':now,':payload':JSON.stringify(report)});
  row=await get();
  return row.payload?result('open',JSON.parse(row.payload),change.rowsAffected===1?unlockCost:0)
    :result('insufficient');
}

export default async function (input, ctx) {
  const u = ctx?.initData?.user;
  if (!Number.isSafeInteger(u?.id) || u.id < 1) return {authenticated:false};
  const user = { id:u.id, first_name:u.first_name, last_name:u.last_name,
    username:u.username, photo_url:u.photo_url, language_code:u.language_code };
  const owner = { ':id': u.id };
  const { action = 'load' } = input || {};
  const now = Date.now();
  if (action === 'forecast') return forecast(input,user,owner,now);
  if (action === 'load') {
    await db.run("INSERT INTO accounts(owner,identity,theme,preferences) VALUES(:id,:info,'dark','{}') ON CONFLICT(owner) DO UPDATE SET identity=excluded.identity WHERE identity<>excluded.identity",
      {...owner, ':info':JSON.stringify(user)});
  } else if (action === 'theme') {
    check(['light','dark'].includes(input.theme));
    await db.run('UPDATE accounts SET theme=:theme WHERE owner=:id', {...owner, ':theme':input.theme});
  } else if (action === 'filters') {
    const {kind,status,sort,country,league} = input.filters;
    check(['','football','hockey'].includes(kind) && ['','live','next','pre'].includes(status) && ['','asc','desc','league'].includes(sort));
    const prefs = {kind,status,sort,country:label(country),league:label(league)};
    await db.run('UPDATE accounts SET preferences=:p WHERE owner=:id', {...owner, ':p':JSON.stringify(prefs)});
  } else if (action === 'clear') {
    await db.run("DELETE FROM favorites WHERE owner=:id AND category='match'", owner);
  } else if (action === 'favorite') {
    const {category, enabled, item} = input;
    check(['team','match'].includes(category) && typeof enabled === 'boolean');
    const data = category === 'team' ? team(item) : fixture(item);
    const key = u.id + ':' + category + ':' + (category === 'team' ? data.name : data.kind + ':' + data.rawId);
    const params = {...owner, ':key':key};
    if (enabled) {
      await db.run('INSERT INTO favorites(key,owner,category,payload,added) VALUES(:key,:id,:cat,:data,:now) ON CONFLICT(key) DO NOTHING',
        {...params, ':cat':category, ':data':JSON.stringify(data), ':now':now});
    } else await db.run('DELETE FROM favorites WHERE owner=:id AND key=:key', params);
  } else if (action === 'start' || action === 'finish') {
    check(typeof input.game === 'string' && /^[a-f0-9-]{36}$/.test(input.game));
    const params = {...owner, ':key':u.id + ':' + input.game};
    if (action === 'start') {
      check([input.team,input.rival].every(v => Number.isInteger(v) && v >= 0 && v < 48) && input.team !== input.rival);
      await db.run('INSERT INTO games(key,owner,team,rival,started) VALUES(:key,:id,:team,:rival,:now) ON CONFLICT(key) DO NOTHING',
        {...params, ':team':input.team, ':rival':input.rival, ':now':now});
      return {authenticated:true, user};
    }
    await db.run('UPDATE games SET finished=:now,scored=:a,conceded=:b,delta=:delta WHERE owner=:id AND key=:key AND finished IS NULL AND started<=:earliest',
      {...params, ...outcome(input.shots), ':now':now, ':earliest':now-8000});
    check(await db.get('SELECT delta FROM games WHERE owner=:id AND key=:key AND finished IS NOT NULL', params));
  } else check(action === 'history');

  const offset = action === 'history' ? input.offset : 0;
  check(Number.isSafeInteger(offset) && offset >= 0);
  const history = await db.all('SELECT team,rival,finished,scored,conceded,delta FROM games WHERE owner=:id AND finished IS NOT NULL ORDER BY finished DESC,key DESC LIMIT 20 OFFSET :offset',
    {...owner, ':offset':offset});
  if (action === 'history') return {authenticated:true,user,history};
  const account = await db.get('SELECT theme,preferences FROM accounts WHERE owner=:id', owner);
  const rows = await db.all('SELECT category,payload FROM favorites WHERE owner=:id ORDER BY added DESC', owner);
  const items = category => rows.filter(r => r.category === category).map(r => JSON.parse(r.payload));
  const reward = action === 'load'
    ? await dailyReward(owner, now)
    : await db.get('SELECT color,points FROM rewards WHERE owner=:id', owner);
  const stats = await db.get(`SELECT count(*) AS played,${balanceSQL} AS balance,
    coalesce(sum(delta>0),0) AS wins,coalesce(sum(scored),0) AS goals
    FROM games WHERE owner=:id AND finished IS NOT NULL`, owner);
  return {color:reward?.color, awarded:reward?.awarded || 0,
    authenticated:true, user, id:user.id, firstName:user.first_name, username:user.username,
    languageCode:user.language_code, theme:account.theme, filters:JSON.parse(account.preferences),
    saved:items('match'), teams:items('team'),
    stats, history};
}
