import {refreshArchive} from './recap.js';
import {allowed,accept,requestData,version,policy,agreement} from './privacy.js';
import { balanceSQL, packs } from './wallet.js';
import { newInvoice, settle } from './payments.js';

const appURL='https://app9216446989.tgcloud.ai/';
const web=(text,view='')=>({text,web_app:{url:appURL+(view?'?view='+view:'')}});
const nav=(text,key)=>({text,callback_data:'ap:'+key});
const home=()=>nav('‹ Главное меню','menu');
const launch=()=>web('Открыть приложение');
const shop=()=>nav('🎟 Магазин','shop');
const profile=()=>nav('👤 Профиль','profile');
const features=()=>nav('Что умеет приложение?','help');
const offers=()=>packs.map(p=>[nav(tickets(p.tickets)+'  ·  '+p.stars+' ⭐','stars:'+p.tickets)]);
const panel=(text,...rows)=>({text,reply_markup:{inline_keyboard:rows}});
const commands=[
  ['privacy','Политика конфиденциальности'],['consent','Согласие на обработку данных'],
  ['mydata','Обращение о персональных данных'],['withdraw','Отзыв согласия'],
  ['start','Главное меню'],['app','Открыть приложение'],['profile','Профиль и баланс'],
  ['shop','Купить билеты за Stars'],['paysupport','Помощь с оплатой'],['terms','Условия покупки'],['favorites','Избранное и экспресс'],
  ['results','Результаты за вчера'],['game','Серия пенальти'],['help','Возможности и две видеоинструкции']
].map(([command,description])=>({command,description}));
const guides=[
  ['pokupka-prognoza.mp4','1. Как открыть два прогноза за 120 билетов'],
  ['kak-sobrat-ekspress.mp4','2. Как собрать экспресс из купленных прогнозов']
];
const firstName=u=>String(u.first_name||'').replace(/[\r\n\t]+/g,' ').trim().slice(0,64);
const tickets=n=>n+' '+(n%100>=11&&n%100<=14?'билетов':n%10===1?'билет':n%10>=2&&n%10<=4?'билета':'билетов');
const privateChat=(chat,u)=>chat?.type==='private'&&Number.isSafeInteger(u?.id)&&u.id>0&&chat.id===u.id&&!u.is_bot;

function welcome(u){
  const name=firstName(u);
  return panel(`Привет${name?', '+name:''}! 👋\nВыбери матч и открой два прогноза с разбором.`,
    [launch()],[features()],[profile(),shop()],[nav('⭐ Избранное','favorites'),web('⚽ Пенальти','game')],
    [nav('Итоги за вчера','results')]);
}

function guidePanel(retry){
  return panel([
    'Что есть в «Агент Прогноз»',
    '📅 Футбол, хоккей, CS2 и Dota 2. Смотри расписание, счёт и итоги за вчера.',
    '🎟 До начала матча открой два прогноза с текстом и голосовым разбором за 120 билетов. Весь игровой день стоит 400.',
    '⭐ Купленные матчи попадут в избранное. Выбери по одному исходу из разных матчей и рассчитай возможную выплату экспресса.',
    '⚽ Сыграй серию пенальти. В день доступно три попытки.',
    '🎁 За первый вход в приложение каждый день получай 20 билетов.'
  ].join('\n\n'),
  ...retry,[web('Расписание','schedule'),web('Итоги за вчера','results')],
  [web('Собрать экспресс','express'),web('Купить день','day')],[launch()],[home()]);
}

// Upload binary MP4s on first use, then reuse the bot's own Telegram file IDs.
async function upload(deps,file){
  const res=await deps.fetch(appURL+file);
  if(!res.ok)throw Error('Missing guide');
  let bytes;
  if(res.arrayBuffer)bytes=new Uint8Array(await res.arrayBuffer());
  else{
    const chunks=[];let size=0;
    for await(const c of res.body){
      size+=c.length;
      if(size>5000000)throw Error('Oversize guide');
      chunks.push(c);
    }
    bytes=new Uint8Array(size);
    let offset=0;
    for(const c of chunks){bytes.set(c,offset);offset+=c.length}
  }
  if(String.fromCharCode(...bytes.slice(4,8))!=='ftyp')throw Error('Invalid MP4');
  return new deps.InputFile(bytes,file,{type:'video/mp4'});
}
async function tutorials(deps,id,only=null){
  const store=deps.kv||deps.cache,retry=[];
  for(const [i,[file,caption]] of guides.entries()){
    if(only!==null&&i!==only)continue;
    const key='guide-20261220-'+i;
    let saved;
    try{saved=await store.get(key)}catch{}
    const send=video=>deps.api.sendVideo({chat_id:id,video,caption,supports_streaming:true,width:1080,height:1920,duration:15});
    try{
      if(saved){
        try{await send(saved);continue}catch(e){if(e.code!==400)throw e}
      }
      let message;
      try{message=await send(await upload(deps,file))}
      catch(e){
        if(e.code&&e.code!==400)throw e;
        // The API also supports server-side retrieval as a video attachment.
        message=await send(appURL+file);
      }
      if(message?.video?.file_id)try{await store.set(key,message.video.file_id)}catch{}
    }catch(e){
      console.warn('Video delivery',i,e.code);
      retry.push([nav('Повторить отправку видео '+(i+1),'video'+i)]);
    }
  }
  return retry;
}

async function setup(api,cache,id){
  // Publish the command list lazily, after an actual private /start.
  try{
    if(!await cache.get('private-commands-privacy-v3')){
      await api.setMyCommands({commands,scope:{type:'all_private_chats'}});
      await cache.set('private-commands-privacy-v3',true,{ttl:86400});
    }
  }catch(e){console.warn('Bot commands',e.code)}
  try{
    await api.setChatMenuButton({chat_id:id,menu_button:{type:'web_app',...web('Открыть')}});
  }catch(e){console.warn('Chat menu',e.code)}
}

async function details(db,u){
  const now=Date.now(),midnight=Math.floor((now+10800000)/86400000)*86400000-10800000;
  const r=await db.get(`SELECT ${balanceSQL} AS balance,
    (SELECT color FROM rewards WHERE owner=:id) AS color,
    (SELECT count(*) FROM unlocks WHERE owner=:id) AS matches,
    (SELECT count(*) FROM operations WHERE owner=:id AND delta IN (-200,-400)) AS days,
    (SELECT count(*) FROM games WHERE owner=:id AND started>=:start AND started<:end) AS used,
    count(*) AS played, coalesce(sum(delta>0),0) AS wins
    FROM games WHERE owner=:id AND finished IS NOT NULL`,{':id':u.id,':start':midnight,':end':midnight+86400000});
  return panel([
    '👤 '+(firstName(u)||'Мой профиль')+(u.username?' · @'+u.username:''),
    'ID '+u.id+(r.color?'  ·  '+r.color:''),
    '\n🎟 Баланс · '+tickets(r.balance),
    'Куплено матчей · '+r.matches+'   |   Дней · '+r.days,
    '\n⚽ Серия пенальти',
    'Победы · '+r.wins+'   |   Поражения · '+(r.played-r.wins),
    'Попыток сегодня · '+Math.max(0,3-r.used)+' из 3'
  ].join('\n'),[shop(),nav('↻ Обновить','profile')],[web('Профиль в приложении','profile')],[home()]);
}

async function store(db,u){
  const result=await db.get('SELECT '+balanceSQL+' AS balance',{':id':u.id});
  return panel(`🎟 Магазин билетов\nБаланс · ${tickets(result.balance)}\n\nВыбери пакет и подтверди оплату в Telegram Stars. Билеты поступят на твой баланс после оплаты.\n\nУсловия /terms · Помощь /paysupport`,
    ...offers(),[web('Магазин в приложении','store')],[profile(),home()]);
}

async function support(db,u,order){
  const owner={':id':u.id};
  if(order){
    const changed=await db.run('UPDATE invoices SET support=:now WHERE owner=:id AND key=:key AND paid IS NOT NULL AND refunded IS NULL',
      {...owner,':now':Date.now(),':key':order});
    if(changed.rowsAffected)return panel('Обращение №'+order.slice(-8)+' зарегистрировано. Сохрани чек Telegram и номер обращения.',[profile()],[home()]);
  }
  const rows=await db.all('SELECT key,tickets,stars,paid,refunded FROM invoices WHERE owner=:id AND paid IS NOT NULL ORDER BY paid DESC LIMIT 5',owner);
  const items=rows.filter(p=>!p.refunded);
  return panel('Помощь с оплатой\n\nПроверь баланс в /profile. Чтобы сообщить о проблеме, выбери платёж ниже. Время указано по Москве.'+
    (items.length?'':'\n\nПодтверждённых покупок нет. Если Stars списаны, сохрани чек и открой историю Stars в Telegram.'),
    ...items.map(p=>[nav(new Date(p.paid+10800000).toISOString().slice(5,16).replace('T',' ')+' · '+p.stars+' ⭐ · Обращение','issue:'+p.key)]),[profile()],[home()]);
}

async function yesterday({db,cache,snapshots}){
  if(snapshots)await refreshArchive(db,cache,Date.now(),snapshots);
  const end=Math.floor((Date.now()+10800000)/86400000)*86400000-10800000;
  const r=await db.get(`SELECT count(verdict) AS total,coalesce(sum(verdict),0) AS wins,count(*)-count(verdict) AS pending
    FROM archive WHERE made<kick AND kick>=:start AND kick<:end`,
    {':start':end-86400000,':end':end});
  const score=r.total?`🟢 Зашло ${r.wins} из ${r.total} матчей · ${Math.round(100*r.wins/r.total)}%\n\nМатч засчитывается, если прошёл хотя бы один из двух прогнозов.`:r.pending?'Предматчевых пар — '+r.pending+'. Завершена проверка 0 матчей.':'За этот день нет сохранённых предматчевых прогнозов.';
  return panel('Итоги за вчера · МСК\n\n'+score,[web('Посмотреть матчи','results')],[home()]);
}

async function screen(deps,u,key,mid){
  const {db,api,cache}=deps;
  switch(key){
    case 'menu':case 'start':return welcome(u);
    case 'profile':case 'balance':return details(db,u);
    case 'shop':return store(db,u);
    case 'terms':return panel('Разовая покупка за Telegram Stars. Билеты открывают прогнозы в приложении и не обмениваются на деньги. Исход матча не гарантирован. Стоимость указана в счёте. Подтверждая покупку, ты принимаешь эти условия. По вопросам оплаты и возврата — /paysupport.',[shop()],[home()]);
    case 'paysupport':return support(db,u);
    case 'help':case 'videos':return guidePanel(await tutorials(deps,u.id));
    case 'results':return yesterday(deps);
    case 'favorites':case 'express':return panel('⭐ Избранное\n\nЗдесь хранятся купленные матчи и любимые команды. Для экспресса выбери по одному прогнозу из двух или более матчей.',
      [web('Мои матчи','favorites'),web('Экспресс','express')],[home()]);
    case 'game':return panel('⚽ Серия пенальти\n\nВыбери клуб и сыграй серию. Победа приносит 10 билетов, поражение стоит 20. Выход во время серии засчитывается как поражение.',
      [web('Выбрать клуб','game')],[home()]);
    case 'app':return panel('Куда перейти?',[launch()],[web('Расписание','schedule'),web('Купить день','day')],[home()]);
  }
  if(/^issue:ap1_[a-f0-9]{32}$/.test(key))return support(db,u,key.slice(6));
  if(key.startsWith('pack:'))return store(db,u);
  return panel('Выбери раздел в меню или нажми /help.',[launch()],[features()],[profile(),shop()]);
}

async function show(deps,u,key,mid){
  const {api}=deps;
  let content;
  try{
    if(mid&&key.startsWith('stars:')){
      const order=await newInvoice(deps.db,u.id,Number(key.slice(6)));
      return await api.sendInvoice({chat_id:u.id,...order.params,start_parameter:'tickets'});
    }
    content=await screen(deps,u,key,mid);
  }
  catch(e){
    console.warn('Bot screen',e.code);
    content=panel('Не удалось получить данные. Проверь баланс в профиле или попробуй позже.',[profile()],[home()]);
  }
  const args={chat_id:u.id,...content};
  // Keep the keyboard below the album. Never reuse a previous shop receipt ID.
  if(mid&&!['help','videos','shop'].includes(key)){
    try{return await api.editMessageText({...args,message_id:mid})}
    catch(e){
      if(/message is not modified/i.test(e.description||e.message))return;
      if(e.code!==400)throw e;
    }
  }
  return api.sendMessage(args);
}

export async function onMessage(message,deps){
  const {chat,from:u,text}=message;
  if(!privateChat(chat,u))return;
  const payment=message.successful_payment||message.refunded_payment;
  if(payment){
    const receipt=await settle(deps.db,u.id,payment,!!message.refunded_payment);
    if(receipt)await deps.api.sendMessage({chat_id:u.id,...panel(
      (receipt.refunded?'Возврат оформлен. Списано ':'✅ Зачислено ')+tickets(receipt.tickets)+'\nБаланс · '+tickets(receipt.balance)+'\nПомощь /paysupport',
      [launch()],[profile()])});
    return;
  }
  if(typeof text!=='string')return;
  const cmd=text.trim().match(/^\/([a-z]+)(?:@\w+)?(?:\s|$)/i)?.[1]?.toLowerCase();
  await route(deps,u,cmd||'unknown');
}

const docs=()=>[[nav('Политика конфиденциальности','privacy')],[nav('Согласие на обработку данных','consent')]];
const acceptKey='agree-'+version;
function gate(){
  return panel('Привет! 👋 Для входа и сохранения прогресса нужно твоё согласие на обработку персональных данных.\n\nПрочитай документы и поставь галочку, чтобы продолжить.',
    ...docs(),[nav('☐ Даю согласие и продолжаю',acceptKey)]);
}
async function route(deps,u,key,mid){
  const {db,api,cache}=deps;
  const send=content=>api.sendMessage({chat_id:u.id,...content});
  if(['privacy','consent'].includes(key)){
    return send(panel(key==='privacy'?policy:agreement,...docs(),[nav('К началу','menu')],[nav('Мои данные','mydata')]));
  }
  if(key==='withdraw')return send(panel('Отозвать согласие? Вход в аккаунт будет закрыт. Чтобы запросить удаление данных, используй /mydata.',
    [nav('Отозвать согласие','confirmwithdraw')],[home()]));
  if(key==='mydata')return send(panel('Выбери тему обращения к владельцу бота. Оно будет зарегистрировано по Telegram ID.',
    [nav('Получить копию данных','access')],[nav('Исправить данные','correct')],[nav('Запросить удаление','delete')],[nav('Отозвать согласие','withdraw')],[home()]));
  if(mid&&['access','correct','delete','confirmwithdraw'].includes(key)){
    const withdraw=key==='confirmwithdraw';
    await requestData(db,u.id,withdraw?'withdraw':key);
    return send(panel(withdraw?'Согласие отозвано. Вход в аккаунт закрыт.':'Обращение зарегистрировано. Его рассмотрит владелец бота.',[nav('Мои данные','mydata')]));
  }
  if(key==='terms'||key==='paysupport'||key.startsWith('issue:'))return show(deps,u,key,mid);
  if(mid&&key===acceptKey){
    await accept(db,u.id,'bot');
    try{await api.editMessageText({chat_id:u.id,message_id:mid,text:'✅ Согласие на обработку персональных данных получено. Управление — /mydata.'})}catch{}
    key='start';mid=undefined;
  }else if(!await allowed(db,u.id)){
    await send(gate());
    return;
  }
  if(mid&&/^video[01]$/.test(key)){
    const retry=await tutorials(deps,u.id,+key.at(-1));
    if(retry.length)await send(panel('Telegram не принял видео. Попробуй ещё раз.',...retry));
    return;
  }
  await show(deps,u,key,mid);
  if(key==='start'){
    const retry=await tutorials(deps,u.id);
    if(retry.length)await send(panel('Не все видео дошли. Попробуй ещё раз.',...retry));
  }
  if(key==='start'||key==='menu')await setup(api,cache,u.id);
}

export async function onCallback(query,deps){
  const {from:u,message,data}=query;
  const valid=privateChat(message?.chat,u)&&Number.isSafeInteger(message.message_id)&&message.message_id>0&&
    typeof data==='string'&&data.startsWith('ap:')&&
    (!/^(ap:stars:|ap:agree-|ap:confirmwithdraw|ap:access|ap:delete|ap:correct)/.test(data)||message.reply_markup?.inline_keyboard?.some(row=>row.some(b=>b.callback_data===data)));
  try{await deps.api.answerCallbackQuery({callback_query_id:query.id,...(valid?{}:{text:'Открой личный чат с ботом и нажми /start.'})})}
  catch(e){console.warn('Callback acknowledgement',e.code)}
  if(valid)await route(deps,u,data.slice(3),message.message_id);
}
