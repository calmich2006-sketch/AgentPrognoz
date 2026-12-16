(() => {
  const tg=window.Telegram?.WebApp;
  if(tg){tg.ready();tg.expand();try{tg.setHeaderColor('#000000');tg.setBackgroundColor('#000000');}catch(_){}}
  const API_HOSTS=['https://site.api.espn.com/apis/site/v2/sports','https://site.web.api.espn.com/apis/site/v2/sports'];
  const LEAGUES=[
    {sport:'football',path:'soccer/eng.1',name:'Премьер-лига',country:'Англия',flag:'ENG',kind:'football'},
    {sport:'football',path:'soccer/eng.2',name:'Чемпионшип',country:'Англия',flag:'ENG',kind:'football'},
    {sport:'football',path:'soccer/eng.3',name:'Лига 1',country:'Англия',flag:'ENG',kind:'football'},
    {sport:'football',path:'soccer/eng.fa',name:'Кубок Англии',country:'Англия',flag:'ENG',kind:'football'},
    {sport:'football',path:'soccer/eng.league_cup',name:'Кубок лиги',country:'Англия',flag:'ENG',kind:'football'},
    {sport:'football',path:'soccer/esp.1',name:'Ла Лига',country:'Испания',flag:'ESP',kind:'football'},
    {sport:'football',path:'soccer/esp.2',name:'Сегунда',country:'Испания',flag:'ESP',kind:'football'},
    {sport:'football',path:'soccer/esp.copa_del_rey',name:'Кубок Испании',country:'Испания',flag:'ESP',kind:'football'},
    {sport:'football',path:'soccer/ger.1',name:'Бундеслига',country:'Германия',flag:'GER',kind:'football'},
    {sport:'football',path:'soccer/ger.2',name:'2. Бундеслига',country:'Германия',flag:'GER',kind:'football'},
    {sport:'football',path:'soccer/ger.dfb_pokal',name:'Кубок Германии',country:'Германия',flag:'GER',kind:'football'},
    {sport:'football',path:'soccer/ita.1',name:'Серия А',country:'Италия',flag:'ITA',kind:'football'},
    {sport:'football',path:'soccer/ita.2',name:'Серия B',country:'Италия',flag:'ITA',kind:'football'},
    {sport:'football',path:'soccer/ita.coppa_italia',name:'Кубок Италии',country:'Италия',flag:'ITA',kind:'football'},
    {sport:'football',path:'soccer/fra.1',name:'Лига 1',country:'Франция',flag:'FRA',kind:'football'},
    {sport:'football',path:'soccer/fra.2',name:'Лига 2',country:'Франция',flag:'FRA',kind:'football'},
    {sport:'football',path:'soccer/ned.1',name:'Эредивизи',country:'Нидерланды',flag:'NED',kind:'football'},
    {sport:'football',path:'soccer/por.1',name:'Примейра-лига',country:'Португалия',flag:'POR',kind:'football'},
    {sport:'football',path:'soccer/bel.1',name:'Про-лига',country:'Бельгия',flag:'BEL',kind:'football'},
    {sport:'football',path:'soccer/tur.1',name:'Суперлига',country:'Турция',flag:'TUR',kind:'football'},
    {sport:'football',path:'soccer/sco.1',name:'Премьершип',country:'Шотландия',flag:'SCO',kind:'football'},
    {sport:'football',path:'soccer/rus.1',name:'Премьер-лига',country:'Россия',flag:'RUS',kind:'football'},
    {sport:'football',path:'soccer/usa.1',name:'MLS',country:'США',flag:'USA',kind:'football'},
    {sport:'football',path:'soccer/mex.1',name:'Лига MX',country:'Мексика',flag:'MEX',kind:'football'},
    {sport:'football',path:'soccer/bra.1',name:'Серия A',country:'Бразилия',flag:'BRA',kind:'football'},
    {sport:'football',path:'soccer/arg.1',name:'Примера Дивизион',country:'Аргентина',flag:'ARG',kind:'football'},
    {sport:'football',path:'soccer/sa.1',name:'Про-лига',country:'Саудовская Аравия',flag:'KSA',kind:'football'},
    {sport:'football',path:'soccer/uefa.champions',name:'Лига чемпионов',country:'Европа',flag:'UEFA',kind:'football'},
    {sport:'football',path:'soccer/uefa.europa',name:'Лига Европы',country:'Европа',flag:'UEFA',kind:'football'},
    {sport:'football',path:'soccer/uefa.europa.conf',name:'Лига конференций',country:'Европа',flag:'UEFA',kind:'football'},
    {sport:'hockey',path:'hockey/nhl',name:'NHL',country:'США / Канада',flag:'NHL',kind:'hockey'}
  ];
  const $=id=>document.getElementById(id);
  const state={sport:'all',date:'today',status:'all',country:'all',league:'all',search:'',sort:'asc',view:'leagues',events:[],loading:true,fetching:false,error:false,updated:null,liveUpdated:null,liveTimer:null,liveRefreshing:false};
  const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('');
  const localDateKey=v=>dateKey(new Date(v));
  const dateFromKey=k=>new Date(Number(k.slice(0,4)),Number(k.slice(4,6))-1,Number(k.slice(6,8)));
  const dayNames=['вс','пн','вт','ср','чт','пт','сб'];
  const monthNames=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  const fullDay=d=>d.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&','<':'<','>':'>','"':'"',"'":'&#39;'}[c]));
  const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+i);return dateKey(d);});
  function recordRate(value){
    if(!value)return null;
    const nums=String(value).match(/\d+/g)?.map(Number)||[];
    if(nums.length<2)return null;
    const [w,l,d=0]=nums,total=w+l+d;
    return total?((w+d*.5)/total):null;
  }
  function poisson(lambda,k){return Math.exp(-lambda)*Math.pow(lambda,k)/factorial(k);}
  function factorial(n){let v=1;for(let i=2;i<=n;i++)v*=i;return v;}
  function buildForecast(e){
    const hr=recordRate(e.home.record),ar=recordRate(e.away.record),hasForm=hr!==null&&ar!==null;
    const strength=(v)=>Math.max(.72,Math.min(1.3,1+(v-.5)*.48));
    const homeFactor=hasForm?strength(hr)/((strength(hr)+strength(ar))/2):1;
    const awayFactor=hasForm?strength(ar)/((strength(hr)+strength(ar))/2):1;
    const baseHome=e.kind==='hockey'?3.05:1.45,baseAway=e.kind==='hockey'?2.75:1.15;
    const lh=baseHome*homeFactor,la=baseAway*awayFactor;
    const hp=Array.from({length:10},(_,i)=>poisson(lh,i)),ap=Array.from({length:10},(_,i)=>poisson(la,i));
    let home=0,draw=0,away=0,over=0;
    for(let i=0;i<10;i++)for(let j=0;j<10;j++){const p=hp[i]*ap[j];if(i>j)home+=p;else if(i===j)draw+=p;else away+=p;if(i+j>(e.kind==='hockey'?5:2))over+=p;}
    const dc=[{name:'Победа '+e.home.name+' или ничья (1X)',p:home+draw},{name:'Победа '+e.away.name+' или ничья (X2)',p:away+draw}].sort((a,b)=>b.p-a.p)[0];
    const totalName=e.kind==='hockey'?'Тотал больше 5.5':'Тотал больше 2.5';
    const total=e.kind==='hockey'?over:over;
    const totals=[{name:totalName,p:total},{name:e.kind==='hockey'?'Тотал меньше 5.5':'Тотал меньше 2.5',p:1-total}].sort((a,b)=>b.p-a.p)[0];
    const picks=[dc,totals].map((x,i)=>({...x,prob:Math.max(.01,Math.min(.99,x.p)),fair:1/Math.max(.01,Math.min(.99,x.p)),type:i?'total':'result'}));
    return {picks,confidence:hasForm?'Низкая · только сезонный баланс':'Низкая · мало статистики',hasForm,lambda:[lh,la]};
  }
  function ensureForecastModal(){
    if($('forecast-modal'))return;
    const el=document.createElement('div');el.id='forecast-modal';el.className='forecast-modal';el.hidden=true;
    el.innerHTML='<div class="forecast-backdrop" data-close="1"></div><section class="forecast-dialog" role="dialog" aria-modal="true" aria-labelledby="forecast-title"><button class="forecast-close" data-close="1" aria-label="Закрыть">×</button><div class="forecast-kicker">АГЕНТ ПРОГНОЗ · АНАЛИТИКА МАТЧА</div><h2 id="forecast-title">Прогнозы на матч</h2><p class="forecast-subtitle" id="forecast-subtitle"></p><div id="forecast-body"></div><p class="forecast-disclaimer">Это базовая статистическая оценка, а не обученная нейросеть. Линии российских букмекеров, xG, составы и травмы пока не подключены. Прогноз не гарантирует результат.</p></section>';
    document.body.appendChild(el);
    el.addEventListener('click',ev=>{if(ev.target.dataset.close==='1')el.hidden=true;});
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')el.hidden=true;});
  }
  function openForecast(e){
    ensureForecastModal();
    const modal=$('forecast-modal'),model=buildForecast(e),date=new Date(e.date);
    const dateText=date.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'});
    const timeText=date.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    const status=e.live?(e.displayClock||e.detail||'Идёт матч'):e.completed?(e.detail||'Матч завершён'):'Начало матча';
    const hasScore=e.home.score!=null&&e.away.score!=null;
    const score=hasScore?esc(e.home.score)+' : '+esc(e.away.score):'— : —';
    const logo=(team)=>team.logo?'<img src="'+esc(team.logo)+'" alt="" onerror="this.style.display=\'none\'">':'<span class="forecast-team-fallback">'+esc((team.name||'?').slice(0,1))+'</span>';
    $('forecast-title').textContent='Прогноз на матч';
    $('forecast-subtitle').textContent=e.league+' · '+(e.kind==='hockey'?'Хоккей':'Футбол');
    const reasons=model.hasForm?'С учётом домашнего преимущества и сезонного баланса команд.':'Базовая оценка по средним голам и фактору домашнего поля.';
    $('forecast-body').innerHTML=
      '<section class="forecast-match-hero">'+
        '<div class="forecast-match-meta"><span>'+esc(dateText)+' · '+timeText+'</span><b class="'+(e.live?'forecast-live':'')+'">'+esc(status)+'</b></div>'+
        '<div class="forecast-versus">'+
          '<div class="forecast-side">'+logo(e.home)+'<b>'+esc(e.home.name)+'</b><small>Хозяева</small></div>'+
          '<div class="forecast-score">'+score+'</div>'+
          '<div class="forecast-side">'+logo(e.away)+'<b>'+esc(e.away.name)+'</b><small>Гости</small></div>'+
        '</div>'+
        '<div class="forecast-match-footer">'+(e.live?'МАТЧ ИДЁТ':e.completed?'РЕЗУЛЬТАТ МАТЧА':'ПРЕДМАТЧЕВЫЙ ПРОГНОЗ')+'</div>'+
      '</section>'+
      '<div class="forecast-picks-heading"><b>ВЕРОЯТНЫЕ ИСХОДЫ</b><span>Оценка модели</span></div>'+
      model.picks.map((p,i)=>'<article class="prediction-card"><div class="prediction-number">ПРОГНОЗ '+(i+1)+'</div><h3>'+esc(p.name)+'</h3><div class="prediction-metrics"><div><small>ВЕРОЯТНОСТЬ</small><b>'+Math.round(p.prob*100)+'%</b></div><div><small>РАСЧЁТНЫЙ КОЭФФИЦИЕНТ</small><b>'+p.fair.toFixed(2)+'</b></div></div><p>'+reasons+'</p></article>').join('')+
      '<div class="forecast-confidence"><span>ТОЧНОСТЬ ОЦЕНКИ</span><b>'+model.confidence+'</b></div>';
    modal.hidden=false;
  }
  const TEAM_RU={
    'Arsenal':'Арсенал','Chelsea':'Челси','Liverpool':'Ливерпуль','Manchester City':'Манчестер Сити','Manchester United':'Манчестер Юнайтед','Tottenham Hotspur':'Тоттенхэм','Newcastle United':'Ньюкасл','Aston Villa':'Астон Вилла','West Ham United':'Вест Хэм','Brighton & Hove Albion':'Брайтон','Everton':'Эвертон','Leicester City':'Лестер','Wolverhampton Wanderers':'Вулверхэмптон','Crystal Palace':'Кристал Пэлас','Nottingham Forest':'Ноттингем Форест','Fulham':'Фулхэм','Brentford':'Брентфорд','Bournemouth':'Борнмут','Ipswich Town':'Ипсвич','Southampton':'Саутгемптон',
    'Real Madrid':'Реал Мадрид','Barcelona':'Барселона','Atletico Madrid':'Атлетико Мадрид','Atlético Madrid':'Атлетико Мадрид','Sevilla':'Севилья','Valencia':'Валенсия','Villarreal':'Вильярреал','Real Sociedad':'Реал Сосьедад','Athletic Club':'Атлетик Бильбао','Girona':'Жирона','Real Betis':'Бетис',
    'Bayern Munich':'Бавария','Borussia Dortmund':'Боруссия Дортмунд','Bayer Leverkusen':'Байер','RB Leipzig':'РБ Лейпциг','Eintracht Frankfurt':'Айнтрахт','Stuttgart':'Штутгарт','Inter Milan':'Интер','Inter':'Интер','AC Milan':'Милан','Milan':'Милан','Juventus':'Ювентус','Napoli':'Наполи','Roma':'Рома','Lazio':'Лацио','Atalanta':'Аталанта','Fiorentina':'Фиорентина',
    'Paris Saint-Germain':'Пари Сен-Жермен','Paris Saint Germain':'Пари Сен-Жермен','Marseille':'Марсель','Monaco':'Монако','Lyon':'Лион','Lille':'Лилль',
    'Ajax':'Аякс','PSV Eindhoven':'ПСВ','Feyenoord':'Фейеноорд','Benfica':'Бенфика','Porto':'Порту','Sporting CP':'Спортинг','Celtic':'Селтик','Rangers':'Рейнджерс',
    'Real Salt Lake':'Реал Солт-Лейк','Inter Miami CF':'Интер Майами','LA Galaxy':'Лос-Анджелес Гэлакси','New York City FC':'Нью-Йорк Сити','Seattle Sounders FC':'Сиэтл Саундерс',
    'Florida Panthers':'Флорида Пантерз','Boston Bruins':'Бостон Брюинз','Toronto Maple Leafs':'Торонто Мейпл Лифс','New York Rangers':'Нью-Йорк Рейнджерс','Edmonton Oilers':'Эдмонтон Ойлерз','Colorado Avalanche':'Колорадо Эвеланш','Dallas Stars':'Даллас Старз','Vegas Golden Knights':'Вегас Голден Найтс','Tampa Bay Lightning':'Тампа-Бэй Лайтнинг','Chicago Blackhawks':'Чикаго Блэкхокс','Pittsburgh Penguins':'Питтсбург Пингвинз','Washington Capitals':'Вашингтон Кэпиталз'
  };
  function russianTeamName(name){
    if(!name)return name;
    if(TEAM_RU[name])return TEAM_RU[name];
    return name.replace(/\\b(FC|CF|AFC|SC|AC|Club|Football Club)\\b/gi,'').replace(/\\s+/g,' ').trim();
  }
  function eventFrom(raw,league){
    const comp=raw.competitions?.[0],sides=comp?.competitors||[];
    const home=sides.find(x=>x.homeAway==='home')||sides[0],away=sides.find(x=>x.homeAway==='away')||sides[1];
    if(!home||!away||!raw.date)return null;
    const status=comp?.status||raw.status||{},type=status.type||{};
    return{id:league.path+':'+raw.id,rawId:raw.id,date:raw.date,day:localDateKey(raw.date),league:league.name,country:league.country,flag:league.flag,kind:league.kind,
      home:{name:russianTeamName(home.team?.displayName||home.team?.name||'Хозяева'),logo:home.team?.logo,score:home.score,record:home.records?.[0]?.summary||home.record?.summary||null},
      away:{name:russianTeamName(away.team?.displayName||away.team?.name||'Гости'),logo:away.team?.logo,score:away.score,record:away.records?.[0]?.summary||away.record?.summary||null},
      state:type.state||'pre',completed:!!type.completed,live:type.state==='in'||type.name==='STATUS_IN_PROGRESS'||type.name==='STATUS_HALFTIME',detail:type.shortDetail||type.detail||type.description||'',
      displayClock:status.displayClock||status.display_clock||'',period:status.period||status.periodNumber||0};
  }
  async function limitedMap(items,limit,worker){
    const out=new Array(items.length);let cursor=0;
    await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(true){const i=cursor++;if(i>=items.length)break;try{out[i]=await worker(items[i]);}catch(error){out[i]={error};}}}));
    return out;
  }
  function mergeEvents(incoming){
    const merged=new Map(state.events.map(e=>[e.id,e]));
    for(const e of incoming)merged.set(e.id,{...merged.get(e.id),...e});
    state.events=Array.from(merged.values()).filter(e=>days.includes(e.day)||e.live).sort((a,b)=>new Date(a.date)-new Date(b.date));
  }
  async function fetchLeagueDay(job){
    let lastError=null;
    for(const host of API_HOSTS){
      try{
        const r=await fetch(host+'/'+job.league.path+'/scoreboard?dates='+job.day+'&limit=500',{headers:{Accept:'application/json'},cache:'no-store'});
        if(!r.ok)throw new Error('HTTP '+r.status);
        const data=await r.json();
        if(!Array.isArray(data.events))throw new Error('Некорректный ответ источника');
        return data.events.map(e=>eventFrom(e,job.league)).filter(Boolean);
      }catch(error){lastError=error;}
    }
    throw lastError||new Error('Все источники ESPN недоступны');
  }
  async function loadFixtures(){
    if(state.loading&&state.events.length)return;
    state.loading=true;state.fetching=true;state.error=false;render();
    const todayJobs=LEAGUES.map(league=>({league,day:days[0]}));
    const laterJobs=[...LEAGUES.map(league=>({league,day:(()=>{const d=new Date();d.setDate(d.getDate()-1);return dateKey(d)})()})),...LEAGUES.flatMap(league=>days.slice(1).map(day=>({league,day})))];
    let failures=0,completed=0;
    const runBatch=async(jobs,limit,showProgress=false)=>{
      let pending=[],flushTimer=null;
      const flush=()=>{
        if(flushTimer){clearTimeout(flushTimer);flushTimer=null;}
        if(pending.length){mergeEvents(pending);pending=[];if(showProgress)render();}
      };
      await limitedMap(jobs,limit,async job=>{
        try{pending.push(...await fetchLeagueDay(job));}
        catch(_){failures++;}
        completed++;
        if(showProgress&&!flushTimer)flushTimer=setTimeout(flush,450);
      });
      flush();
    };
    await runBatch(todayJobs,10,true);
    state.loading=false;state.error=state.events.length===0&&failures===todayJobs.length;
    state.updated=new Date();populateFilters();render();
    if(!state.liveTimer){state.liveTimer=setInterval(refreshLiveScores,30000);refreshLiveScores();}
    await runBatch(laterJobs,6,false);
    state.fetching=false;
    state.error=state.events.length===0&&failures===todayJobs.length+laterJobs.length;
    state.updated=new Date();
    $('updated-at').textContent=state.error?'ИСТОЧНИК ВРЕМЕННО НЕДОСТУПЕН':'ОБНОВЛЕНО '+state.updated.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    render();
  }
