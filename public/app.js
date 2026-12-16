(() => {
  const tg = window.Telegram?.WebApp;
  if (tg) { tg.ready(); tg.expand(); try { tg.setHeaderColor('#101722'); tg.setBackgroundColor('#101722'); } catch (_) {} }

  const API = 'https://site.api.espn.com/apis/site/v2/sports';
  const LEAGUES = [
    { sport:'football', path:'soccer/eng.1', name:'Премьер-лига', country:'Англия', flag:'🏴', kind:'football' },
    { sport:'football', path:'soccer/esp.1', name:'Ла Лига', country:'Испания', flag:'🇪🇸', kind:'football' },
    { sport:'football', path:'soccer/ger.1', name:'Бундеслига', country:'Германия', flag:'🇩🇪', kind:'football' },
    { sport:'football', path:'soccer/ita.1', name:'Серия А', country:'Италия', flag:'🇮🇹', kind:'football' },
    { sport:'football', path:'soccer/fra.1', name:'Лига 1', country:'Франция', flag:'🇫🇷', kind:'football' },
    { sport:'football', path:'soccer/ned.1', name:'Эредивизи', country:'Нидерланды', flag:'🇳🇱', kind:'football' },
    { sport:'football', path:'soccer/por.1', name:'Примейра-лига', country:'Португалия', flag:'🇵🇹', kind:'football' },
    { sport:'football', path:'soccer/uefa.champions', name:'Лига чемпионов', country:'Европа', flag:'🌍', kind:'football' },
    { sport:'hockey', path:'hockey/nhl', name:'NHL', country:'США / Канада', flag:'🏒', kind:'hockey' }
  ];

  const $ = id => document.getElementById(id);
  const state = { sport:'all', date:'all', country:'all', league:'all', search:'', liveOnly:false, events:[], loading:true, error:false, updated:null, liveUpdated:null, liveTimer:null };
  const dateKey = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('');
  const localDateKey = value => { const d = new Date(value); return dateKey(d); };
  const dateFromKey = key => new Date(Number(key.slice(0,4)),Number(key.slice(4,6))-1,Number(key.slice(6,8)));
  const dayNames = ['вс','пн','вт','ср','чт','пт','сб'];
  const monthNames = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  const fullDay = d => d.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'});
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const days = Array.from({length:7},(_,i)=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+i);return dateKey(d);});

  function eventFrom(raw, league) {
    const comp = raw.competitions?.[0];
    const sides = comp?.competitors || [];
    const home = sides.find(x=>x.homeAway==='home') || sides[0];
    const away = sides.find(x=>x.homeAway==='away') || sides[1];
    if (!home || !away || !raw.date) return null;
    const status = comp?.status || raw.status || {};
    const type = status.type || {};
    return {
      id: league.path + ':' + raw.id, rawId:raw.id, date:raw.date, day:localDateKey(raw.date),
      league:league.name,country:league.country,flag:league.flag,kind:league.kind,
      home:{name:home.team?.displayName || home.team?.name || 'Хозяева',logo:home.team?.logo,score:home.score},
      away:{name:away.team?.displayName || away.team?.name || 'Гости',logo:away.team?.logo,score:away.score},
      state:type.state || 'pre', completed:!!type.completed, live:type.state==='in',
      detail:type.shortDetail || type.detail || type.description || '',
      displayClock:status.displayClock || status.display_clock || '', period:status.period || status.periodNumber || 0,
      venue:comp?.venue?.fullName || ''
    };
  }

  async function limitedMap(items, limit, worker) {
    const results = new Array(items.length); let cursor = 0;
    const runners = Array.from({length:Math.min(limit,items.length)},async()=>{while(true){const i=cursor++;if(i>=items.length)break;try{results[i]=await worker(items[i]);}catch(error){results[i]={error};}}});
    await Promise.all(runners); return results;
  }

  async function loadFixtures() {
    state.loading=true; state.error=false; render();
    const jobs=[];
    for (const league of LEAGUES) for (const day of days) jobs.push({league,day});
    let failures=0;
    const results=await limitedMap(jobs,8,async job=>{
      const url = API + '/' + job.league.path + '/scoreboard?dates=' + job.day + '&limit=100';
      const response=await fetch(url,{headers:{Accept:'application/json'}});
      if(!response.ok) throw new Error('HTTP '+response.status);
      const data=await response.json();
      return (data.events||[]).map(event=>eventFrom(event,job.league)).filter(Boolean);
    });
    const all=[];
    for(const result of results){if(result?.error){failures++;continue;}if(Array.isArray(result))all.push(...result);}
    const unique=new Map(all.map(event=>[event.id,event]));
    state.events=Array.from(unique.values()).filter(event=>days.includes(event.day)).sort((a,b)=>new Date(a.date)-new Date(b.date));
    state.loading=false; state.error=failures===jobs.length;
    state.updated=new Date();
    $('updated-at').textContent='ОБНОВЛЕНО '+state.updated.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    populateFilters(); render();
  }

  function filtered() {
    return state.events.filter(event=>{
      if(state.sport!=='all'&&event.kind!==state.sport)return false;
      if(state.date!=='all'&&event.day!==state.date)return false;
      if(state.country!=='all'&&event.country!==state.country)return false;
      if(state.league!=='all'&&event.league!==state.league)return false;
      if(state.liveOnly&&!event.live)return false;
      if(state.search){const hay=[event.home.name,event.away.name,event.league,event.country].join(' ').toLocaleLowerCase('ru');if(!hay.includes(state.search.toLocaleLowerCase('ru')))return false;}
      return true;
    });
  }

  function populateFilters() {
    const visibleLeagues=LEAGUES.filter(l=>state.sport==='all'||l.kind===state.sport);
    const countries=[...new Set(visibleLeagues.map(l=>l.country))].sort((a,b)=>a.localeCompare(b,'ru'));
    const leagues=visibleLeagues.filter(l=>state.country==='all'||l.country===state.country);
    const country=$('country-filter'), league=$('league-filter');
    const oldCountry=state.country, oldLeague=state.league;
    country.innerHTML='<option value="all">Все страны</option>'+countries.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
    if(countries.includes(oldCountry)||oldCountry==='all')country.value=oldCountry;else state.country=country.value='all';
    league.innerHTML='<option value="all">Все турниры</option>'+leagues.map(l=>'<option value="'+esc(l.name)+'">'+esc(l.name)+'</option>').join('');
    if(leagues.some(l=>l.name===oldLeague)||oldLeague==='all')league.value=oldLeague;else state.league=league.value='all';
  }

  function renderDates() {
    const strip=$('date-strip');
    strip.innerHTML='<button class="date-chip '+(state.date==='all'?'active':'')+'" data-date="all"><small>все</small><b>7</b><small>дней</small></button>'+days.map(key=>{
      const d=dateFromKey(key),active=state.date===key;
      return '<button class="date-chip '+(active?'active':'')+'" data-date="'+key+'"><small>'+dayNames[d.getDay()]+'</small><b>'+d.getDate()+'</b><small>'+monthNames[d.getMonth()].slice(0,3)+'</small></button>';
    }).join('');
    const first=dateFromKey(days[0]),last=dateFromKey(days[6]);
    $('week-label').textContent=first.getDate()+' '+monthNames[first.getMonth()].slice(0,3)+' — '+last.getDate()+' '+monthNames[last.getMonth()].slice(0,3);
  }

  function teamMarkup(team,score,showScore) {
    return '<div class="team">'+(team.logo?'<img src="'+esc(team.logo)+'" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">':'<span style="width:19px;flex:0 0 19px"></span>')+'<span class="team-name">'+esc(team.name)+'</span>'+(showScore?'<span class="team-score">'+esc(score??'—')+'</span>':'')+'</div>';
  }

  function card(event) {
    const d=new Date(event.date),time=d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    const hasScore=event.live||event.completed||event.home.score!=null||event.away.score!=null;
    const status=event.live?'LIVE':event.completed?(event.detail||'Завершён'):event.detail&&event.detail!=='Scheduled'?event.detail:'НАЧАЛО';
    const period=event.kind==='hockey'?(event.period?event.period+'-й период':'Хоккей'):'';
    const clock=event.live?(event.displayClock||event.detail||'Идёт матч'):'';
    return '<article class="match-card"><div class="match-time"><b>'+time+'</b><small>'+(event.kind==='hockey'?'ХОККЕЙ':'ФУТБОЛ')+'</small></div><div class="teams">'+teamMarkup(event.away,event.away.score,hasScore)+teamMarkup(event.home,event.home.score,hasScore)+'</div><div class="match-state '+(event.live?'live':'')+'"><b>'+(event.live?'● LIVE':esc(status))+'</b>'+(event.live?'<span class="live-clock">'+esc(clock)+'</span>'+(period?'<span class="live-period">'+esc(period)+'</span>':''):'')+'</div></article>';
  }

  function render() {
    renderDates();
    const liveButton=$('live-filter'); if(liveButton){liveButton.classList.toggle('active',state.liveOnly);liveButton.setAttribute('aria-pressed',String(state.liveOnly));}
    document.querySelectorAll('.sport-tab').forEach(button=>button.classList.toggle('active',button.dataset.sport===state.sport));
    $('results-title').textContent=state.liveOnly?'Матчи в прямом эфире':state.date==='all'?'Все матчи':fullDay(dateFromKey(state.date));
    if(state.loading){$('matches').innerHTML='<div class="loading"><span class="spinner"></span><b>Загружаем расписание</b><small>Собираем матчи из спортивных лиг</small></div>';$('match-count').textContent='…';return;}
    if(state.error){$('matches').innerHTML='<div class="error"><b>Не удалось загрузить расписание</b><small>Источник временно не отвечает. Проверьте подключение и попробуйте ещё раз.</small><button class="retry" id="retry">Повторить загрузку</button></div>';$('match-count').textContent='—';return;}
    const events=filtered();
    $('match-count').textContent=events.length+' '+(events.length===1?'матч':events.length<5?'матча':'матчей');
    if(!events.length){$('matches').innerHTML='<div class="empty"><span class="empty-icon">◷</span><b>Матчей не найдено</b><small>На выбранную дату или по заданным фильтрам событий нет. Попробуйте изменить параметры.</small></div>';return;}
    const groups=new Map();
    events.forEach(event=>{if(!groups.has(event.day))groups.set(event.day,[]);groups.get(event.day).push(event);});
    $('matches').innerHTML=Array.from(groups.entries()).map(([day,dayEvents])=>{
      const d=dateFromKey(day),byLeague=new Map();
      dayEvents.forEach(event=>{if(!byLeague.has(event.league))byLeague.set(event.league,[]);byLeague.get(event.league).push(event);});
      const leaguesHtml=Array.from(byLeague.entries()).map(([name,items])=>'<div class="league-label"><span class="flag">'+esc(items[0].flag)+'</span>'+esc(items[0].country)+' · '+esc(name)+'</div>'+items.map(card).join('')).join('');
      return '<section class="day-group"><h3 class="day-title">'+esc(fullDay(d))+'</h3>'+leaguesHtml+'</section>';
    }).join('');
  }


  async function refreshLiveScores() {
    if (document.visibilityState === 'hidden' || state.loading) return;
    const today=dateKey(new Date());
    const results=await limitedMap(LEAGUES,5,async league=>{
      const response=await fetch(API+'/'+league.path+'/scoreboard?dates='+today+'&limit=100',{headers:{Accept:'application/json'},cache:'no-store'});
      if(!response.ok) throw new Error('HTTP '+response.status);
      const data=await response.json();
      return (data.events||[]).map(event=>eventFrom(event,league)).filter(Boolean);
    });
    let successful=0;
    const updates=new Map();
    for(const result of results){if(Array.isArray(result)){successful++;for(const event of result)updates.set(event.id,event);}}
    if(!successful)return;
    const existing=new Map(state.events.map(event=>[event.id,event]));
    for(const [id,event] of updates) existing.set(id,{...existing.get(id),...event});
    state.events=Array.from(existing.values()).sort((a,b)=>new Date(a.date)-new Date(b.date));
    state.liveUpdated=new Date();
    $('updated-at').textContent='LIVE · '+state.liveUpdated.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    render();
  }

  function startLiveUpdates() {
    if(state.liveTimer)clearInterval(state.liveTimer);
    state.liveTimer=setInterval(refreshLiveScores,20000);
  }

  $('live-filter').addEventListener('click',()=>{state.liveOnly=!state.liveOnly;if(state.liveOnly)state.date='all';render();if(state.liveOnly)refreshLiveScores();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshLiveScores();});
  document.querySelectorAll('.sport-tab').forEach(button=>button.addEventListener('click',()=>{
    state.sport=button.dataset.sport;state.country='all';state.league='all';populateFilters();render();
  }));
  $('date-strip').addEventListener('click',event=>{const button=event.target.closest('[data-date]');if(!button)return;state.date=button.dataset.date;render();});
  $('country-filter').addEventListener('change',event=>{state.country=event.target.value;state.league='all';populateFilters();render();});
  $('league-filter').addEventListener('change',event=>{state.league=event.target.value;render();});
  $('search').addEventListener('input',event=>{state.search=event.target.value.trim();render();});
  $('refresh').addEventListener('click',loadFixtures);
  $('matches').addEventListener('click',event=>{if(event.target.id==='retry')loadFixtures();});

  loadFixtures().then(()=>{startLiveUpdates();refreshLiveScores();});
})();