(() => {
  const tg=window.Telegram?.WebApp;
  const themeButton=document.getElementById('theme-toggle');
  let savedTheme='dark';
  try{savedTheme=localStorage.getItem('agentprognoz-theme')||'dark';}catch(_){}
  document.body.dataset.theme=savedTheme==='light'?'light':'dark';
  function applyTheme(theme){
    const next=theme==='light'?'light':'dark';
    document.body.dataset.theme=next;
    try{localStorage.setItem('agentprognoz-theme',next);}catch(_){}
    themeButton?.setAttribute('aria-label',next==='dark'?'Включить светлую тему':'Включить тёмную тему');
    themeButton?.setAttribute('title',next==='dark'?'Светлая тема':'Тёмная тема');
    if(themeButton)themeButton.innerHTML=next==='dark'?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>';
    if(tg){try{tg.setHeaderColor(next==='light'?'#F4F5F7':'#08090B');tg.setBackgroundColor(next==='light'?'#F4F5F7':'#08090B');}catch(_){}}
  }
  applyTheme(document.body.dataset.theme);
  themeButton?.addEventListener('click',()=>applyTheme(document.body.dataset.theme==='dark'?'light':'dark'));
  if(tg){tg.ready();tg.expand();}
  const API_HOSTS=['https://site.api.espn.com/apis/site/v2/sports','https://site.web.api.espn.com/apis/site/v2/sports'];
  const API=API_HOSTS[0];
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
  const state={sport:'all',date:'today',status:'all',country:'all',league:'all',search:'',sort:'asc',view:'matches',events:[],loading:true,fetching:false,error:false,updated:null,liveUpdated:null,liveTimer:null,liveRefreshing:false,saved:[],activeForecast:null};
  try{state.saved=JSON.parse(localStorage.getItem('agentprognoz-saved-matches')||'[]');if(!Array.isArray(state.saved))state.saved=[];}catch(_){state.saved=[];}
  function persistSaved(){try{localStorage.setItem('agentprognoz-saved-matches',JSON.stringify(state.saved));}catch(_){}}
  function renderSaved(){const list=$('saved-list');if(!list)return;$('saved-count').textContent=state.saved.length;$('profile-saved-count').textContent=state.saved.length;$('saved-total').textContent=state.saved.length+' матчей в избранном';if(!state.saved.length){list.innerHTML='<div class="empty"><b>Избранное пока пусто</b><small>Открой матч и нажми «Избранное», чтобы добавить его сюда.</small></div>';return;}list.innerHTML=state.saved.map(m=>'<article class="saved-match"><div class="saved-match-meta"><span>'+esc(m.league)+'</span><time>'+new Date(m.date).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})+' · '+new Date(m.date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})+'</time></div><div class="saved-match-teams"><b>'+esc(m.home)+'</b><span>VS</span><b>'+esc(m.away)+'</b></div><div class="saved-match-actions"><span>В избранном</span><button type="button" data-remove-saved="'+esc(m.id)+'">Убрать</button></div></article>').join('');}
  function saveActiveForecast(){const e=state.activeForecast;if(!e)return;const id=e.id,index=state.saved.findIndex(x=>x.id===id);if(index>=0)state.saved.splice(index,1);else state.saved.unshift({id,home:e.home.name,away:e.away.name,league:e.league,date:e.date,kind:e.kind});persistSaved();renderSaved();updateSaveForecastButton();}
  function updateSaveForecastButton(){const b=$('save-forecast'),e=state.activeForecast;if(!b||!e)return;const saved=state.saved.some(x=>x.id===e.id);b.classList.toggle('is-saved',saved);b.setAttribute('aria-pressed',String(saved));b.setAttribute('aria-label',saved?'Убрать матч из избранного':'Добавить матч в избранное');b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.75 5.57 6.15.9-4.45 4.33 1.05 6.12L12 17.03l-5.5 2.89 1.05-6.12L3.1 9.47l6.15-.9L12 3Z"/></svg><span>'+(saved?'В избранном':'Избранное')+'</span>';}
  const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('');
  const localDateKey=v=>dateKey(new Date(v));
  const dateFromKey=k=>new Date(Number(k.slice(0,4)),Number(k.slice(4,6))-1,Number(k.slice(6,8)));
  const dayNames=['вс','пн','вт','ср','чт','пт','сб'];
  const monthNames=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
  const fullDay=d=>d.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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
  function recentTeamMetrics(payload,teamId,cutoff){
    const events=payload?.events||payload?.team?.events||payload?.season?.events||[],rows=[];
    const scoreOf=value=>{
      if(value&&typeof value==='object')value=value.displayValue??value.value??value.score;
      const n=Number(String(value??'').replace(/[^0-9.-]/g,''));
      return Number.isFinite(n)?n:NaN;
    };
    for(const entry of events){
      const event=entry?.event||entry,comp=event?.competitions?.[0]||entry?.competitions?.[0];
      const sides=comp?.competitors||event?.competitors||[];
      const mine=sides.find(x=>String(x.team?.id??x.id)===String(teamId));
      const opponent=sides.find(x=>String(x.team?.id??x.id)!==String(teamId));
      if(!mine||!opponent)continue;
      const status=comp?.status||event?.status||entry?.status||{};
      const type=status.type||status;
      const state=String(type.state||status.state||'').toLowerCase();
      const statusName=String(type.name||status.name||'').toUpperCase();
      const completed=type.completed===true||status.completed===true||state==='post'||state==='completed'||/FINAL|FULL_TIME|GAME_OVER/.test(statusName);
      if(!completed)continue;
      const gf=scoreOf(mine.score),ga=scoreOf(opponent.score);
      const date=new Date(event.date||entry.date||comp?.date);
      if(!Number.isFinite(gf)||!Number.isFinite(ga)||Number.isNaN(date.getTime())||date>=cutoff)continue;
      rows.push({date,gf,ga});
    }
    rows.sort((a,b)=>b.date-a.date);
    const last=rows.slice(0,10);
    if(!last.length)return null;
    const weights=last.map((_,i)=>Math.pow(.86,i)),total=weights.reduce((a,b)=>a+b,0);
    const avg=key=>last.reduce((sum,row,i)=>sum+row[key]*weights[i],0)/total;
    return {played:last.length,gf:avg('gf'),ga:avg('ga'),results:last.map(x=>x.gf>x.ga?'W':x.gf===x.ga?'D':'L')};
  }
  async function fetchRecentTeamForm(e,team){
    if(!team?.id)return null;
    const leaguePath=String(e.id||'').slice(0,String(e.id||'').lastIndexOf(':'));
    if(!leaguePath)return null;
    for(const host of API_HOSTS)try{
      const url=host+'/'+leaguePath+'/teams/'+encodeURIComponent(team.id)+'/schedule?limit=100';
      const response=await fetch(url,{headers:{Accept:'application/json'},cache:'no-store'});
      if(!response.ok)continue;
      const payload=await response.json();
      const metrics=recentTeamMetrics(payload,team.id,new Date(e.date));
      if(metrics?.played)return metrics;
    }catch(_){}
    return null;
  }
  function modelWithRecentForm(e,homeForm,awayForm){
    if(!homeForm||!awayForm)return null;
    const hockey=e.kind==='hockey';
    const sample=Math.min(homeForm.played||0,awayForm.played||0);
    if(sample<4)return null;
    const baseH=hockey?3.05:1.45,baseA=hockey?2.75:1.15;
    const hWeight=Math.min(.78,(homeForm.played/10)*.78);
    const aWeight=Math.min(.78,(awayForm.played/10)*.78);
    const lh=Math.max(.2,Math.min(hockey?7:4,
      (baseH*(1-hWeight)+((homeForm.gf+awayForm.ga)/2)*hWeight)*(hockey?1.025:1.045)));
    const la=Math.max(.2,Math.min(hockey?7:4,
      (baseA*(1-aWeight)+((awayForm.gf+homeForm.ga)/2)*aWeight)*(hockey?.985:.955)));
    const maxGoals=hockey?18:14;
    const hp=Array.from({length:maxGoals+1},(_,i)=>poisson(lh,i));
    const ap=Array.from({length:maxGoals+1},(_,i)=>poisson(la,i));
    const homeGoals=Array(maxGoals+1).fill(0),awayGoals=Array(maxGoals+1).fill(0),totals=Array(maxGoals*2+1).fill(0),scoreGrid=[];
    let homeWin=0,draw=0,awayWin=0,btts=0;
    for(let i=0;i<=maxGoals;i++)for(let j=0;j<=maxGoals;j++){
      const p=hp[i]*ap[j];scoreGrid.push({h:i,a:j,p});homeGoals[i]+=p;awayGoals[j]+=p;totals[i+j]+=p;
      if(i>j)homeWin+=p;else if(i===j)draw+=p;else awayWin+=p;
      if(i>0&&j>0)btts+=p;
    }
    const tail=(arr,line,over)=>arr.reduce((sum,p,i)=>sum+((over?i>line:i<=line)?p:0),0);
    const raw=[],add=(family,name,test)=>{const p=scoreGrid.reduce((sum,s)=>sum+(test(s.h,s.a)?s.p:0),0);raw.push({family,name,p,test});};
    if(hockey){
      [4.5,5.5,6.5].forEach(line=>{add('total','Тотал больше '+line,(h,a)=>h+a>line);add('total','Тотал меньше '+line,(h,a)=>h+a<=line);});
      [1.5,2.5].forEach(line=>{add('home-team','Хозяева: индивидуальный тотал больше '+line,(h)=>h>line);add('away-team','Гости: индивидуальный тотал больше '+line,(_,a)=>a>line);});
    }else{
      add('result','Победа хозяев',(h,a)=>h>a);add('result','Ничья',(h,a)=>h===a);add('result','Победа гостей',(h,a)=>h<a);
      [1.5,2.5,3.5].forEach(line=>{add('total','Тотал больше '+line,(h,a)=>h+a>line);add('total','Тотал меньше '+line,(h,a)=>h+a<=line);});
      [0.5,1.5].forEach(line=>{add('home-team','Хозяева: индивидуальный тотал больше '+line,(h)=>h>line);add('away-team','Гости: индивидуальный тотал больше '+line,(_,a)=>a>line);});
      add('btts','Обе команды забьют — да',(h,a)=>h>0&&a>0);add('btts','Обе команды забьют — нет',(h,a)=>h===0||a===0);
    }
    const reliability=Math.min(.82,Math.sqrt(sample/10));
    const candidates=raw.map(x=>({...x,probability:.5+(x.p-.5)*reliability})).filter(x=>x.probability>=.50&&x.probability<(.666666-1e-6));
    candidates.sort((x,y)=>y.probability-x.probability);
    const selected=[];
    for(const item of candidates){
      if(selected.length===12)break;
      // Allow multiple distinct markets from the same family; the overlap test below rejects near-duplicates.
      const compatible=selected.every(chosen=>{
        let overlap=0;
        for(const score of scoreGrid)if(item.test(score.h,score.a)&&chosen.test(score.h,score.a))overlap+=score.p;
        const smaller=Math.min(item.p,chosen.p);
        return smaller>0&&overlap/smaller>=.18;
      });
      if(!compatible)continue;
      selected.push({...item,prob:item.probability,fair:1/item.probability});
    }
    const confidence=sample>=8?'Ограниченная · 8–10 последних матчей на команду':sample>=5?'Умеренно низкая · короткая выборка':'Низкая · мало наблюдений';
    return {picks:selected,confidence,homeForm,awayForm,lambda:[lh,la],sample,reliability};
  }
  function updateRecentForecast(e,model){
    if(!model||state.activeForecast?.id!==e.id)return;
    const list=$('forecast-body')?.querySelector('.minimal-picks');if(!list)return;
    if(!model.picks.length){list.innerHTML='<div class="analysis-empty">Нет подходящих экспертных исходов для этого матча.</div>';return;}
    list.innerHTML=model.picks.slice(0,2).map(p=>'<article class="minimal-pick"><div class="minimal-pick-copy"><span>'+esc(p.source||'ПРОГНОЗ МОДЕЛИ')+'</span><b>'+esc(p.name)+'</b></div><div class="minimal-pick-odds"><small>БУКМЕКЕРСКИЙ КОЭФФИЦИЕНТ</small><strong>'+(p.realOdds&&Number.isFinite(Number(p.fair))?Number(p.fair).toFixed(2):'—')+'</strong></div></article>').join('');
  }
  function americanToDecimal(value,decimal=false){
    if(value&&typeof value==='object'){
      value=value.decimalOdds??value.decimal??value.moneyLine??value.moneyline??value.odds??value.value??value.displayValue??value.close?.odds??value.close?.value??value.current?.odds??value.current?.value;
      if(value&&typeof value==='object')value=value.displayValue??value.value;
    }
    let raw=String(value??'').trim().replace(/[−–]/g,'-').replace(/,/g,'.');
    if(!raw||/^(?:EVEN|EVS|PK|PICK)$/i.test(raw))return /^EVEN|EVS$/i.test(raw)?2:null;
    raw=raw.replace(/^\+/,'');
    const n=Number(raw);
    if(!Number.isFinite(n)||n===0)return null;
    const result=decimal||Math.abs(n)>0&&n>=1.01&&n<=20? n : n>0?1+n/100:1+100/Math.abs(n);
    return Number.isFinite(result)&&result>1.01&&result<1000?result:null;
  }
  function oddsValue(obj){
    if(!obj||typeof obj!=='object')return obj;
    return obj.decimalOdds??obj.decimal??obj.moneyLine??obj.moneyline??obj.odds??obj.value??obj.displayValue??obj.close?.odds??obj.close?.value??obj.current?.odds??obj.current?.value;
  }
  function oddsName(value){return String(value||'').trim().toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/\s+/g,' ');}
  async function fetchRealMatchOdds(e){
    const leaguePath=String(e.id||'').slice(0,String(e.id||'').lastIndexOf(':'));
    if(!leaguePath||!e.rawId)return [];
    const picks=[];
    const add=(name,value,source,market,line)=>{
      const price=americanToDecimal(value,Boolean(value&&typeof value==='object'&&(value.decimalOdds||value.decimal)));
      if(price)picks.push({name,fair:price,source:source||'',market,line});
    };
    const parseRows=rows=>{
      for(const row of rows||[]){
        const provider=row.provider?.name||row.providerName||row.bookmaker?.name||'';
        const home=row.homeTeamOdds||row.homeOdds||row.home||{};
        const away=row.awayTeamOdds||row.awayOdds||row.away||{};
        const draw=row.drawOdds||row.tieOdds||row.draw||{};
        const homePrice=home.moneyLine??home.moneyline??home.odds??home.decimalOdds??home;
        const awayPrice=away.moneyLine??away.moneyline??away.odds??away.decimalOdds??away;
        const drawPrice=draw.moneyLine??draw.moneyline??draw.odds??draw.decimalOdds??draw;
        if(e.kind!=='hockey'){
          add('Победа '+e.home.name,homePrice,provider,'1X2');
          add('Ничья',drawPrice,provider,'1X2');
          add('Победа '+e.away.name,awayPrice,provider,'1X2');
        }else{
          add('Победа '+e.home.name,homePrice,provider,'Победитель матча');
          add('Победа '+e.away.name,awayPrice,provider,'Победитель матча');
        }
        const total=Number(row.overUnder??row.total?.line??row.total);
        const over=row.overOdds??row.over?.odds??row.over?.price??row.over;
        const under=row.underOdds??row.under?.odds??row.under?.price??row.under;
        if(Number.isFinite(total)){
          add('Тотал больше '+total,over,provider,'Тотал',total);
          add('Тотал меньше '+total,under,provider,'Тотал',total);
        }
        const markets=Array.isArray(row.markets)?row.markets:[];
        for(const market of markets){
          const marketName=String(market.name||market.type||'').toLowerCase();
          for(const outcome of market.outcomes||market.selections||[]){
            const label=outcome.name||outcome.label||outcome.description;
            const price=outcome.price??outcome.odds??outcome.decimalOdds;
            if(!label)continue;
            const name=String(label).toLowerCase().includes('over')?'Тотал больше '+(outcome.point??market.point??''):
              String(label).toLowerCase().includes('under')?'Тотал меньше '+(outcome.point??market.point??''):
              label;
            add(name,price,provider,marketName,outcome.point??market.point);
          }
        }
      }
    };
    for(const host of API_HOSTS){
      try{
        const response=await fetch(host+'/'+leaguePath+'/summary?event='+encodeURIComponent(e.rawId)+'&enable=odds',{headers:{Accept:'application/json'},cache:'no-store'});
        if(!response.ok)continue;
        const data=await response.json();
        parseRows(data.pickcenter);
        if(picks.length)break;
      }catch(_){}
    }
    if(!picks.length){
      try{
        const parts=leaguePath.split('/');
        if(parts.length===2){
          const core='https://sports.core.api.espn.com/v2/sports/'+parts[0]+'/leagues/'+parts[1]+'/events/'+encodeURIComponent(e.rawId)+'/competitions/'+encodeURIComponent(e.rawId)+'/odds?limit=20';
          const response=await fetch(core,{headers:{Accept:'application/json'},cache:'no-store'});
          if(response.ok){
            const payload=await response.json();
            const resolved=await Promise.all((payload.items||[]).slice(0,15).map(async item=>{
              if(item.$ref){try{const r=await fetch(item.$ref.replace(/^http:/,'https:'),{headers:{Accept:'application/json'},cache:'no-store'});return r.ok?await r.json():item;}catch(_){return item;}}
              return item;
            }));
            parseRows(resolved);
          }
        }
      }catch(_){}
    }
    const unique=new Map();
    for(const quote of picks){
      const key=oddsName(quote.name)+'|'+String(quote.line??'');
      const old=unique.get(key);
      // For a given outcome keep the shortest available price, reducing the
      // risk of displaying a stale outlier from an alternate provider.
      if(!old)unique.set(key,[quote]);else unique.get(key).push(quote);
    }
    return [...unique.values()].map(group=>{const sorted=group.slice().sort((a,b)=>a.fair-b.fair);return sorted[Math.floor((sorted.length-1)/2)];});
  }
  async function loadRecentForecast(e){
    const list=$('forecast-body')?.querySelector('.minimal-picks');
    if(list)list.innerHTML='<div class="analysis-loading"><span class="spinner"></span><b>Анализируем форму команд и сверяем букмекерскую линию…</b></div>';
    const [homeForm,awayForm,rawOdds]=await Promise.all([fetchRecentTeamForm(e,e.home),fetchRecentTeamForm(e,e.away),fetchRealMatchOdds(e)]);
    if(state.activeForecast?.id!==e.id)return;
    const recentModel=modelWithRecentForm(e,homeForm,awayForm);
    // Always return two match selections. Use recent results when available,
    // otherwise fall back to the event's season-record baseline model.
    const fallback=buildForecast(e);
    const expertModel=recentModel?.picks?.length>=2?recentModel:{
      ...fallback,
      picks:fallback.picks.map((p,i)=>({
        ...p,
        family:i===0?'result':'total',
        probability:p.prob,
        name:p.name,
        realOdds:false
      }))
    };
    const cleanProvider=value=>{const name=String(value||'').trim();if(!name||/(consensus|accuscore|numberfire|teamrankings|projection|predict|model|espn analytics|unknown|not available)/i.test(name))return '';return name;};
    const odds=rawOdds.map(x=>({...x,source:cleanProvider(x.source)})).filter(x=>x.source&&Number.isFinite(Number(x.fair))&&Number(x.fair)>=1.01);
    const findOdds=pick=>{
      const normalized=oddsName(pick.name);
      const isTotal=pick.family==='total';
      const isTeam=pick.family==='home-team'||pick.family==='away-team';
      const teamName=pick.family==='home-team'?e.home.name:pick.family==='away-team'?e.away.name:'';
      const lineMatch=pick.name.match(/(\\d+(?:\\.\\d+)?)/);
      const targetLine=lineMatch?Number(lineMatch[1]):null;
      const isOver=/больше|over/i.test(pick.name);
      const isUnder=/меньше|under/i.test(pick.name);
      const aliases=pick.family==='btts'
        ? (pick.name.toLowerCase().includes('да')?['both teams to score - yes','both teams score - yes','btts yes','yes']:['both teams to score - no','both teams score - no','btts no','no'])
        : [];
      const matches=odds.filter(x=>{
        const name=oddsName(x.name),market=oddsName(x.market);
        if(pick.family==='result'){
          const target=pick.name==='Победа хозяев'?'Победа '+e.home.name:pick.name==='Победа гостей'?'Победа '+e.away.name:'Ничья';
          return name===oddsName(target);
        }
        if(isTotal){
          if(!name.startsWith(normalized))return false;
          return Number.isFinite(Number(x.line))&&targetLine!==null&&Math.abs(Number(x.line)-targetLine)<.001;
        }
        if(isTeam){
          const team=oddsName(teamName);
          const identifiesTeam=name.includes(team)||market.includes(team);
          const identifiesTeamTotal=/team.?total|individual.?total|тотал.*команд|команд.*тотал/.test(market);
          const direction=isOver?/over|больше/.test(name):isUnder?/under|меньше/.test(name):false;
          const lineOk=targetLine===null||!Number.isFinite(Number(x.line))||Math.abs(Number(x.line)-targetLine)<.001;
          return (identifiesTeam&&(/over|under|больше|меньше/.test(name)||identifiesTeamTotal)||identifiesTeamTotal&&direction)&&lineOk;
        }
        if(pick.family==='btts')return aliases.some(alias=>name===oddsName(alias)||name.includes(oddsName(alias)))||(/both teams to score|обе команды забьют|btts/.test(market)&&aliases.some(alias=>name.includes(oddsName(alias))));
        return false;
      }).filter(x=>Number(x.fair)>=1.5);
      if(!matches.length)return null;
      matches.sort((a,b)=>((pick.probability*b.fair)-1)-((pick.probability*a.fair)-1));
      return matches[0];
    };
    const selected=[];
    for(const expertPick of expertModel.picks){
      const quote=findOdds(expertPick);
      if(quote){
        const edge=(expertPick.probability*quote.fair)-1;
        if(edge>0&&!selected.some(x=>oddsName(x.name)===oddsName(quote.name)&&String(x.line??'')===String(quote.line??''))){
          selected.push({...quote,expertProbability:expertPick.probability,edge,realOdds:true});
          continue;
        }
      }
      // Keep the prediction visible even when the odds feed has no matching line.
      selected.push({...expertPick,source:'ПРОГНОЗ МОДЕЛИ',realOdds:false});
      if(selected.length===2)break;
    }
    updateRecentForecast(e,{picks:selected.slice(0,2),confidence:expertModel.confidence});
  }
  function closeForecast(){
    const modal=$('forecast-modal');
    if(!modal||modal.hidden||modal.classList.contains('is-closing'))return;
    modal.classList.remove('is-open');
    modal.classList.add('is-closing');
    const dialog=modal.querySelector('.forecast-dialog');
    const finish=()=>{modal.hidden=true;modal.classList.remove('is-closing');};
    dialog?.addEventListener('animationend',finish,{once:true});
    window.setTimeout(finish,420);
  }
  function ensureForecastModal(){
    if($('forecast-modal'))return;
    const el=document.createElement('div');el.id='forecast-modal';el.className='forecast-modal';el.hidden=true;
    el.innerHTML='<div class="forecast-backdrop" data-close="1"></div><section class="forecast-dialog" role="dialog" aria-modal="true" aria-labelledby="forecast-title"><button class="forecast-close" data-close="1" aria-label="Закрыть">×</button><div class="forecast-kicker">АГЕНТ ПРОГНОЗ</div><h2 id="forecast-title">Прогнозы на матч</h2><p class="forecast-subtitle" id="forecast-subtitle"></p><div id="forecast-body"></div></section>';
    document.body.appendChild(el);
    el.addEventListener('click',ev=>{if(ev.target.dataset.close==='1')closeForecast();if(ev.target.closest('#save-forecast'))saveActiveForecast();});
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')closeForecast();});
  }
  function analysisStatValue(value){
    if(value===null||value===undefined||value==='')return '—';
    if(typeof value==='object')return value.displayValue||value.value||'—';
    return String(value);
  }
  function renderMatchAnalysis(data,e){
    const box=data?.boxscore||{},teams=box.teams||[],stats=[];
    for(const team of teams){
      const side=team.homeAway==='home'?'home':'away';
      for(const item of team.statistics||[]){
        const name=item.label||item.name||item.abbreviation;
        if(!name)continue;
        let row=stats.find(x=>x.name===name);
        if(!row){row={name,home:'—',away:'—'};stats.push(row);}
        row[side]=analysisStatValue(item.displayValue??item.value);
      }
    }
    const leaders=(data?.leaders||[]).flatMap(group=>(group.leaders||[]).slice(0,2).map(item=>({
      category:group.displayName||group.name||'Лидер',
      athlete:item.athlete?.displayName||item.athlete?.fullName||'',
      value:item.displayValue||item.value||''
    }))).filter(x=>x.athlete);
    const injuries=(data?.injuries||[]).flatMap(group=>(group.injuries||[]).map(item=>({
      team:group.displayName||group.team?.displayName||'',
      player:item.athlete?.displayName||item.athlete?.fullName||'',
      status:item.status||item.type?.description||item.details||'Статус не указан'
    }))).filter(x=>x.player);
    const odds=(data?.pickcenter||[]).slice(0,2);
    const escText=esc;
    let html='<section class="live-analysis"><div class="live-analysis-heading"><div><b>ДАННЫЕ МАТЧА</b><small>Статистика из доступного фида ESPN</small></div><span class="analysis-source">ESPN</span></div>';
    if(stats.length){
      html+='<div class="analysis-table"><div class="analysis-table-head"><span>ПОКАЗАТЕЛЬ</span><b>'+escText(e.home.name)+'</b><b>'+escText(e.away.name)+'</b></div>'+
        stats.slice(0,12).map(row=>'<div class="analysis-table-row"><span>'+escText(row.name)+'</span><b>'+escText(row.home)+'</b><b>'+escText(row.away)+'</b></div>').join('')+'</div>';
    }else{
      html+='<div class="analysis-empty">Подробная командная статистика для этого события пока не опубликована источником.</div>';
    }
    if(leaders.length)html+='<div class="analysis-subsection"><b>ЛИДЕРЫ</b><div class="analysis-leaders">'+leaders.slice(0,6).map(x=>'<div><small>'+escText(x.category)+'</small><b>'+escText(x.athlete)+'</b><span>'+escText(x.value)+'</span></div>').join('')+'</div></div>';
    if(injuries.length)html+='<div class="analysis-subsection"><b>СОСТАВ И ПОТЕРИ</b><div class="analysis-injuries">'+injuries.slice(0,8).map(x=>'<div><b>'+escText(x.player)+'</b><span>'+escText(x.team)+' · '+escText(x.status)+'</span></div>').join('')+'</div>';
    else html+='<div class="analysis-subsection"><b>СОСТАВ И ПОТЕРИ</b><p class="analysis-muted">Источник не передал подтверждённый список травм или отсутствующих игроков.</p></div>';
    if(odds.length)html+='<div class="analysis-subsection"><b>КОЭФФИЦИЕНТЫ ИЗ ФИДА</b><div class="analysis-odds">'+odds.map(x=>'<div><b>'+escText(x.provider?.name||'Источник')+'</b><span>'+escText(x.details||x.overUnder||'Линия доступна')+'</span></div>').join('')+'</div></div>';
    html+='</section>';
    return html;
  }
  async function loadMatchAnalysis(e){
    const target=$('match-analysis-content');
    if(!target)return;
    target.innerHTML='<div class="analysis-loading"><span class="spinner"></span><b>Запрашиваем расширенную статистику…</b></div>';
    let payload=null,lastError=null;
    for(const host of API_HOSTS){
      try{
        const response=await fetch(host+'/'+e.id.split(':')[0]+'/summary?event='+encodeURIComponent(e.rawId),{headers:{Accept:'application/json'},cache:'no-store'});
        if(!response.ok)throw new Error('HTTP '+response.status);
        payload=await response.json();break;
      }catch(error){lastError=error;}
    }
    if(state.activeForecast?.id!==e.id)return;
    if(!payload){
      target.innerHTML='<div class="analysis-empty">Не удалось получить расширенную статистику. Основная карточка и базовая оценка остаются доступны.</div>';
      return;
    }
    target.innerHTML=renderMatchAnalysis(payload,e);
  }
  function openForecast(e){
    ensureForecastModal();
    state.activeForecast=e;
    const modal=$('forecast-modal'),model=buildForecast(e),date=new Date(e.date);
    const dateText=date.toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'});
    const timeText=date.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    const hasScore=e.home.score!=null&&e.away.score!=null;
    const score=hasScore?esc(e.home.score)+' : '+esc(e.away.score):'— : —';
    const logo=(team)=>team.logo?'<img src="'+esc(team.logo)+'" alt="" onerror="this.style.display=\'none\'">':'<span class="forecast-team-fallback">'+esc((team.name||'?').slice(0,1))+'</span>';
    $('forecast-title').textContent='Прогнозы';
    $('forecast-subtitle').textContent=e.league+' · '+dateText+' · '+timeText;
    $('forecast-body').innerHTML=
      '<section class="forecast-match-hero">'+
        '<div class="forecast-versus">'+
          '<div class="forecast-side">'+logo(e.home)+'<b>'+esc(e.home.name)+'</b></div>'+
          '<div class="forecast-score">'+score+'</div>'+
          '<div class="forecast-side">'+logo(e.away)+'<b>'+esc(e.away.name)+'</b></div>'+
        '</div>'+
        '<div class="forecast-match-footer"><span>'+(e.kind==='hockey'?'ХОККЕЙ':'ФУТБОЛ')+'</span><span>'+(e.live?'LIVE':e.completed?'ЗАВЕРШЁН':'НАЧАЛО · '+timeText)+'</span></div>'+
      '</section>'+
      '<section class="minimal-picks" aria-label="Два прогноза">'+(!e.live&&!e.completed?
        '<div class="analysis-loading"><span class="spinner"></span><b>Ищем актуальные букмекерские котировки…</b></div>':
        '<div class="analysis-empty">Для live и завершённых матчей предварительный прогноз не публикуется.</div>')+'</section>'+
      '<button type="button" id="save-forecast" class="save-forecast" aria-pressed="'+String(state.saved.some(x=>x.id===e.id))+'"></button>';
    modal.hidden=false;
    updateSaveForecastButton();
    modal.classList.remove('is-closing','is-open');
    requestAnimationFrame(()=>modal.classList.add('is-open'));
    if(!e.live&&!e.completed)loadRecentForecast(e);
  }
  const TEAM_RU={
    'Arsenal':'Арсенал','Chelsea':'Челси','Liverpool':'Ливерпуль','Manchester City':'Манчестер Сити','Manchester United':'Манчестер Юнайтед','Tottenham Hotspur':'Тоттенхэм','Newcastle United':'Ньюкасл','Aston Villa':'Астон Вилла','West Ham United':'Вест Хэм','Brighton & Hove Albion':'Брайтон','Everton':'Эвертон','Leicester City':'Лестер','Wolverhampton Wanderers':'Вулверхэмптон','Crystal Palace':'Кристал Пэлас','Nottingham Forest':'Ноттингем Форест','Fulham':'Фулхэм','Brentford':'Брентфорд','Bournemouth':'Борнмут','Ipswich Town':'Ипсвич','Southampton':'Саутгемптон',
    'Real Madrid':'Реал Мадрид','Barcelona':'Барселона','Atletico Madrid':'Атлетико Мадрид','Atlético Madrid':'Атлетико Мадрид','Sevilla':'Севилья','Valencia':'Валенсия','Villarreal':'Вильярреал','Real Sociedad':'Реал Сосьедад','Athletic Club':'Атлетик Бильбао','Girona':'Жирона','Real Betis':'Бетис',
    'Bayern Munich':'Бавария','Borussia Dortmund':'Боруссия Дортмунд','Bayer Leverkusen':'Байер','RB Leipzig':'РБ Лейпциг','Eintracht Frankfurt':'Айнтрахт','Stuttgart':'Штутгарт','Inter Milan':'Интер','Inter':'Интер','AC Milan':'Милан','Milan':'Милан','Juventus':'Ювентус','Napoli':'Наполи','Roma':'Рома','Lazio':'Лацио','Atalanta':'Аталанта','Fiorentina':'Фиорентина',
    'Paris Saint-Germain':'Пари Сен-Жермен','Paris Saint Germain':'Пари Сен-Жермен','Marseille':'Марсель','Monaco':'Монако','Lyon':'Лион','Lille':'Лилль',
    'Ajax':'Аякс','PSV Eindhoven':'ПСВ','Feyenoord':'Фейеноорд','Benfica':'Бенфика','Porto':'Порту','Sporting CP':'Спортинг','Celtic':'Селтик','Rangers':'Рейнджерс',
    'Real Salt Lake':'Реал Солт-Лейк','Inter Miami CF':'Интер Майами','LA Galaxy':'Лос-Анджелес Гэлакси','New York City FC':'Нью-Йорк Сити','Seattle Sounders FC':'Сиэтл Саундерс',
    'Florida Panthers':'Флорида Пантерз','Boston Bruins':'Бостон Брюинз','Toronto Maple Leafs':'Торонто Мейпл Лифс','New York Rangers':'Нью-Йорк Рейнджерс','Edmonton Oilers':'Эдмонтон Ойлерз','Colorado Avalanche':'Колорадо Эвеланш','Dallas Stars':'Даллас Старз','Vegas Golden Knights':'Вегас Голден Найтс','Tampa Bay Lightning':'Тампа-Бэй Лайтнинг','Chicago Blackhawks':'Чикаго Блэкхокс','Pittsburgh Penguins':'Питтсбург Пингвинз','Washington Capitals':'Вашингтон Кэпиталз',
    'Manchester City':'Манчестер Сити','Manchester United':'Манчестер Юнайтед','Tottenham Hotspur':'Тоттенхэм','Newcastle United':'Ньюкасл','Aston Villa':'Астон Вилла','West Ham United':'Вест Хэм','Brighton & Hove Albion':'Брайтон','Nottingham Forest':'Ноттингем Форест','Wolverhampton Wanderers':'Вулверхэмптон','Leeds United':'Лидс','Burnley':'Бёрнли','Sunderland':'Сандерленд','Sheffield United':'Шеффилд Юнайтед','Sheffield Wednesday':'Шеффилд Уэнсдей','Leicester City':'Лестер','Everton':'Эвертон','Fulham':'Фулхэм','Brentford':'Брентфорд','Bournemouth':'Борнмут','Crystal Palace':'Кристал Пэлас',
    'Real Madrid':'Реал Мадрид','Barcelona':'Барселона','Atletico Madrid':'Атлетико Мадрид','Atlético Madrid':'Атлетико Мадрид','Athletic Club':'Атлетик Бильбао','Real Sociedad':'Реал Сосьедад','Real Betis':'Бетис','Villarreal':'Вильярреал','Sevilla':'Севилья','Valencia':'Валенсия','Girona':'Жирона','Osasuna':'Осасуна','Getafe':'Хетафе','Celta Vigo':'Сельта','Mallorca':'Мальорка','Espanyol':'Эспаньол',
    'Bayern Munich':'Бавария','Borussia Dortmund':'Боруссия Дортмунд','Bayer Leverkusen':'Байер','RB Leipzig':'РБ Лейпциг','Eintracht Frankfurt':'Айнтрахт','Borussia Monchengladbach':'Боруссия Мёнхенгладбах','VfB Stuttgart':'Штутгарт','Wolfsburg':'Вольфсбург','Werder Bremen':'Вердер','Schalke 04':'Шальке 04',
    'Inter Milan':'Интер','Inter':'Интер','AC Milan':'Милан','Milan':'Милан','Juventus':'Ювентус','Napoli':'Наполи','Roma':'Рома','Lazio':'Лацио','Atalanta':'Аталанта','Fiorentina':'Фиорентина','Bologna':'Болонья','Torino':'Торино',
    'Paris Saint-Germain':'Пари Сен-Жермен','Paris Saint Germain':'Пари Сен-Жермен','Marseille':'Марсель','Monaco':'Монако','Lyon':'Лион','Lille':'Лилль','Nice':'Ницца','Lens':'Ланс','Rennes':'Ренн',
    'Ajax':'Аякс','PSV Eindhoven':'ПСВ','Feyenoord':'Фейеноорд','Benfica':'Бенфика','Porto':'Порту','Sporting CP':'Спортинг','Celtic':'Селтик','Rangers':'Рейнджерс',
    'Arsenal':'Арсенал','Chelsea':'Челси','Liverpool':'Ливерпуль','Pittsburgh Penguins':'Питтсбург Пингвинз','Washington Capitals':'Вашингтон Кэпиталз',
    'Manchester City FC':'Манчестер Сити','Man City':'Манчестер Сити','Man United':'Манчестер Юнайтед','Spurs':'Тоттенхэм','Newcastle':'Ньюкасл','Wolves':'Вулверхэмптон','Brighton and Hove Albion':'Брайтон энд Хоув Альбион',
    'Alaves':'Алавес','Deportivo Alaves':'Алавес','Athletic Bilbao':'Атлетик Бильбао','Atletico de Madrid':'Атлетико Мадрид','Real Valladolid':'Вальядолид','Las Palmas':'Лас-Пальмас','Rayo Vallecano':'Райо Вальекано','Leganes':'Леганес','Almeria':'Альмерия','Cadiz':'Кадис',
    'Borussia Mönchengladbach':'Боруссия Мёнхенгладбах','Mainz 05':'Майнц 05','TSG Hoffenheim':'Хоффенхайм','Hoffenheim':'Хоффенхайм','FC Augsburg':'Аугсбург','Augsburg':'Аугсбург','FC Koln':'Кёльн','Köln':'Кёльн','Union Berlin':'Унион Берлин','Heidenheim':'Хайденхайм','Freiburg':'Фрайбург',
    'Udinese':'Удинезе','Sassuolo':'Сассуоло','Genoa':'Дженоа','Sampdoria':'Сампдория','Cagliari':'Кальяри','Parma':'Парма','Como':'Комо','Lecce':'Лечче','Empoli':'Эмполи','Hellas Verona':'Верона','Verona':'Верона','Monza':'Монца',
    'Strasbourg':'Страсбур','Stade Rennais':'Ренн','Stade de Reims':'Реймс','Toulouse':'Тулуза','Montpellier':'Монпелье','Nantes':'Нант','Brest':'Брест','Le Havre':'Гавр','Auxerre':'Осер','Saint-Etienne':'Сент-Этьен',
    'AZ Alkmaar':'АЗ Алкмар','FC Twente':'Твенте','Utrecht':'Утрехт','Heerenveen':'Херенвен','Club Brugge':'Брюгге','Anderlecht':'Андерлехт','Union Saint-Gilloise':'Юнион Сент-Жиллуаз','Shakhtar Donetsk':'Шахтёр Донецк','Dynamo Kyiv':'Динамо Киев',
    'Boca Juniors':'Бока Хуниорс','River Plate':'Ривер Плейт','Flamengo':'Фламенго','Palmeiras':'Палмейрас','Santos':'Сантос','Corinthians':'Коринтианс','Sao Paulo':'Сан-Паулу','São Paulo':'Сан-Паулу','Gremio':'Гремио','Grêmio':'Гремио',
    'Los Angeles FC':'Лос-Анджелес','LAFC':'Лос-Анджелес','Atlanta United':'Атланта Юнайтед','Austin FC':'Остин','Portland Timbers':'Портленд Тимберс','Vancouver Whitecaps':'Ванкувер Уайткэпс','CF Montreal':'Монреаль','New York Red Bulls':'Нью-Йорк Ред Буллз','Philadelphia Union':'Филадельфия Юнион',
    'Anaheim Ducks':'Анахайм Дакс','Buffalo Sabres':'Баффало Сейбрз','Calgary Flames':'Калгари Флэймз','Carolina Hurricanes':'Каролина Харрикейнз','Columbus Blue Jackets':'Коламбус Блю Джекетс','Detroit Red Wings':'Детройт Ред Уингз','Los Angeles Kings':'Лос-Анджелес Кингз','Minnesota Wild':'Миннесота Уайлд','Montreal Canadiens':'Монреаль Канадиенс','Nashville Predators':'Нэшвилл Предаторз','New Jersey Devils':'Нью-Джерси Девилз','New York Islanders':'Нью-Йорк Айлендерс','Ottawa Senators':'Оттава Сенаторз','Philadelphia Flyers':'Филадельфия Флайерз','San Jose Sharks':'Сан-Хосе Шаркс','St. Louis Blues':'Сент-Луис Блюз','Winnipeg Jets':'Виннипег Джетс','Seattle Kraken':'Сиэтл Кракен','Utah Hockey Club':'Юта','Utah Mammoth':'Юта Маммот',
    'Manchester United FC':'Манчестер Юнайтед','Tottenham':'Тоттенхэм','Tottenham Hotspur FC':'Тоттенхэм','West Ham':'Вест Хэм','Wolverhampton':'Вулверхэмптон','Brighton':'Брайтон','Leeds':'Лидс',
    'Atlético de Madrid':'Атлетико Мадрид','Real Betis Balompie':'Бетис','RC Celta':'Сельта','RCD Mallorca':'Мальорка','RCD Espanyol':'Эспаньол','Getafe CF':'Хетафе','CA Osasuna':'Осасуна','Rayo Vallecano de Madrid':'Райо Вальекано',
    'Bayern':'Бавария','FC Bayern Munich':'Бавария','BVB':'Боруссия Дортмунд','Bayer 04 Leverkusen':'Байер','Borussia Mönchengladbach':'Боруссия Мёнхенгладбах','1. FC Union Berlin':'Унион Берлин','FC St. Pauli':'Санкт-Паули','St Pauli':'Санкт-Паули','TSG 1899 Hoffenheim':'Хоффенхайм',
    'FC Internazionale Milano':'Интер','Internazionale':'Интер','ACF Fiorentina':'Фиорентина','SSC Napoli':'Наполи','AS Roma':'Рома','SS Lazio':'Лацио','Parma Calcio 1913':'Парма','Como 1907':'Комо',
    'Paris SG':'Пари Сен-Жермен','PSG':'Пари Сен-Жермен','Olympique de Marseille':'Марсель','Olympique Lyonnais':'Лион','AS Monaco':'Монако','LOSC Lille':'Лилль','OGC Nice':'Ницца','RC Lens':'Ланс','Stade Brestois 29':'Брест','AS Saint-Etienne':'Сент-Этьен',
    'Sporting Lisbon':'Спортинг','Sporting Clube de Portugal':'Спортинг','FC Porto':'Порту','SL Benfica':'Бенфика','AZ':'АЗ Алкмар','Club Brugge KV':'Брюгге','Royal Antwerp':'Антверпен','Fenerbahce':'Фенербахче','Fenerbahçe':'Фенербахче','Galatasaray':'Галатасарай','Besiktas':'Бешикташ','Beşiktaş':'Бешикташ',
    'Olympiacos':'Олимпиакос','Panathinaikos':'Панатинаикос','PAOK':'ПАОК','Red Star Belgrade':'Црвена Звезда','Crvena Zvezda':'Црвена Звезда','Partizan Belgrade':'Партизан','Dinamo Zagreb':'Динамо Загреб','Hajduk Split':'Хайдук','FC Copenhagen':'Копенгаген','Bodø/Glimt':'Будё-Глимт','Bodo Glimt':'Будё-Глимт','Rosenborg':'Русенборг','Malmö FF':'Мальмё',
    'Zenit St Petersburg':'Зенит','Zenit':'Зенит','CSKA Moscow':'ЦСКА','Spartak Moscow':'Спартак Москва','Lokomotiv Moscow':'Локомотив Москва','Dynamo Moscow':'Динамо Москва','Krasnodar':'Краснодар','Rubin Kazan':'Рубин','Rostov':'Ростов','Akron Togliatti':'Акрон','Baltika Kaliningrad':'Балтика',
    'Al Nassr':'Аль-Наср','Al-Nassr':'Аль-Наср','Al Hilal':'Аль-Хиляль','Al-Hilal':'Аль-Хиляль','Al Ittihad':'Аль-Иттихад','Al-Ahli':'Аль-Ахли','Al Ahli':'Аль-Ахли','Al Shabab':'Аль-Шабаб','Al Ettifaq':'Аль-Иттифак',
    'Inter Miami':'Интер Майами','New York City':'Нью-Йорк Сити','Seattle Sounders':'Сиэтл Саундерс','Atlanta United FC':'Атланта Юнайтед','Vancouver Whitecaps FC':'Ванкувер Уайткэпс','CF Montréal':'Монреаль'
  };

  Object.assign(TEAM_RU,{
    'Man City':'Манчестер Сити','Man United':'Манчестер Юнайтед','Nottm Forest':'Ноттингем Форест','Nott\'m Forest':'Ноттингем Форест',
    'Ath Madrid':'Атлетико Мадрид','Ath Bilbao':'Атлетик Бильбао','Betis':'Бетис','Sociedad':'Реал Сосьедад','Alaves':'Алавес','Leganes':'Леганес','Valladolid':'Вальядолид',
    'Mönchengladbach':'Боруссия Мёнхенгладбах','Gladbach':'Боруссия Мёнхенгладбах','Leverkusen':'Байер','Koln':'Кёльн','Köln':'Кёльн',
    'Internazionale':'Интер','Inter Milan':'Интер','AC Milan':'Милан','Milan':'Милан','Hellas Verona':'Верона',
    'Paris SG':'Пари Сен-Жермен','Paris Saint-Germain':'Пари Сен-Жермен','St Etienne':'Сент-Этьен','Saint Etienne':'Сент-Этьен',
    'Man Utd':'Манчестер Юнайтед','Man City FC':'Манчестер Сити','Tottenham Hotspur FC':'Тоттенхэм','West Bromwich Albion':'Вест Бромвич','West Brom':'Вест Бромвич',
    'Wolverhampton Wanderers':'Вулверхэмптон','Sheffield Utd':'Шеффилд Юнайтед','Sheffield Wed':'Шеффилд Уэнсдей','Newcastle Utd':'Ньюкасл',
    'Racing Santander':'Расинг Сантандер','Deportivo La Coruna':'Депортиво','Deportivo La Coruña':'Депортиво','Real Zaragoza':'Реал Сарагоса',
    'Bayern München':'Бавария','Borussia Dortmund':'Боруссия Дортмунд','Eintracht Frankfurt':'Айнтрахт Франкфурт','RB Leipzig':'РБ Лейпциг',
    'Fenerbahce':'Фенербахче','Besiktas':'Бешикташ','Trabzonspor':'Трабзонспор','Galatasaray':'Галатасарай',
    'Al Nassr FC':'Аль-Наср','Al Hilal SFC':'Аль-Хиляль','Al Ittihad Club':'Аль-Иттихад','Al Ahli Saudi':'Аль-Ахли',
    'New York Red Bulls':'Нью-Йорк Ред Буллз','Sporting Kansas City':'Спортинг Канзас-Сити','San Diego FC':'Сан-Диего','FC Cincinnati':'Цинциннати',
    'Vegas Golden Knights':'Вегас Голден Найтс','New York Islanders':'Нью-Йорк Айлендерс','New Jersey Devils':'Нью-Джерси Девилз','Carolina Hurricanes':'Каролина Харрикейнз',
    'Seattle Kraken':'Сиэтл Кракен','Utah Mammoth':'Юта Маммот','Utah Hockey Club':'Юта'
  });
  Object.assign(TEAM_RU,{"Carolina Hurricanes":"Каролина Харрикейнз","St. Louis Blues":"Сент-Луис Блюз","Los Angeles Kings":"Лос-Анджелес Кингз","Seattle Kraken":"Сиэтл Кракен","New Jersey Devils":"Нью-Джерси Девилз","New York Islanders":"Нью-Йорк Айлендерс","New York Rangers":"Нью-Йорк Рейнджерс","Pittsburgh Penguins":"Питтсбург Пингвинз","Vegas Golden Knights":"Вегас Голден Найтс","Tampa Bay Lightning":"Тампа-Бэй Лайтнинг","Boston Bruins":"Бостон Брюинз","Toronto Maple Leafs":"Торонто Мейпл Лифс","Montreal Canadiens":"Монреаль Канадиенс","Ottawa Senators":"Оттава Сенаторз","Buffalo Sabres":"Баффало Сейбрз","Detroit Red Wings":"Детройт Ред Уингз","Chicago Blackhawks":"Чикаго Блэкхокс","Colorado Avalanche":"Колорадо Эвеланш","Dallas Stars":"Даллас Старз","Edmonton Oilers":"Эдмонтон Ойлерз","Vancouver Canucks":"Ванкувер Кэнакс","Calgary Flames":"Калгари Флэймз","Florida Panthers":"Флорида Пантерз","Washington Capitals":"Вашингтон Кэпиталз","Philadelphia Flyers":"Филадельфия Флайерз","Minnesota Wild":"Миннесота Уайлд","Anaheim Ducks":"Анахайм Дакс","Nashville Predators":"Нэшвилл Предаторз","Winnipeg Jets":"Виннипег Джетс","Columbus Blue Jackets":"Коламбус Блю Джекетс","Utah Mammoth":"Юта Маммот","Braga":"Брага","Sporting CP":"Спортинг","Sporting Lisbon":"Спортинг","Atletico Madrid":"Атлетико Мадрид","Atlético Madrid":"Атлетико Мадрид","Athletic Club":"Атлетик Бильбао","Paris Saint-Germain":"Пари Сен-Жермен","Wolverhampton Wanderers":"Вулверхэмптон","Sheffield Wednesday":"Шеффилд Уэнсдей","Huddersfield Town":"Хаддерсфилд Таун","Barnsley":"Барнсли","Luton Town":"Лутон Таун","Sheffield United":"Шеффилд Юнайтед","Leeds United":"Лидс Юнайтед","Sunderland":"Сандерленд","Burnley":"Бёрнли","West Bromwich Albion":"Вест Бромвич Альбион","Queens Park Rangers":"Куинз Парк Рейнджерс","Stoke City":"Сток Сити","Blackburn Rovers":"Блэкберн Роверс","Bristol City":"Бристоль Сити","Coventry City":"Ковентри Сити","Norwich City":"Норвич Сити","Middlesbrough":"Мидлсбро","Millwall":"Миллуолл","Preston North End":"Престон Норт Энд","Portsmouth":"Портсмут","Derby County":"Дерби Каунти"});
  function russianTeamName(name){
    if(!name)return name;
    if(TEAM_RU[name])return TEAM_RU[name];
    const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,'and').replace(/\b(FC|CF|AFC|SC|AC|Club|Football Club)\b/gi,'').replace(/[^a-z0-9]+/gi,' ').replace(/\s+/g,' ').trim().toLowerCase();
    const normalized=normalize(name);
    const alias=Object.keys(TEAM_RU).find(key=>normalize(key)===normalized);
    if(alias)return TEAM_RU[alias];
    const cleaned=name.replace(/\b(FC|CF|AFC|SC|AC|Club|Football Club)\b/gi,'').replace(/\s+/g,' ').trim();
    const known={united:'Юнайтед',city:'Сити',town:'Таун',rovers:'Роверс',wanderers:'Уондерерс',athletic:'Атлетик',sporting:'Спортинг',real:'Реал',racing:'Расинг',county:'Каунти',hotspur:'Хотспур',saints:'Сэйнтс',albion:'Альбион',bayern:'Бавария',borussia:'Боруссия',dynamo:'Динамо',dinamo:'Динамо',olympique:'Олимпик',olympiacos:'Олимпиакос',internacional:'Интернасьонал',atletico:'Атлетико',athletico:'Атлетико',rovers:'Роверс',wanderers:'Уондерерс',town:'Таун',albion:'Альбион'};
    const transliterate=word=>{
      let w=word.toLowerCase();
      const rules=[[/tch/g,'ч'],[/sch/g,'ш'],[/sh/g,'ш'],[/ch/g,'ч'],[/zh/g,'ж'],[/kh/g,'х'],[/ph/g,'ф'],[/th/g,'т'],[/ck/g,'к'],[/qu/g,'кв'],[/oo/g,'у'],[/ee/g,'и'],[/ea/g,'и'],[/ou/g,'у'],[/ow/g,'ау'],[/ai/g,'эй'],[/ay/g,'эй'],[/oy/g,'ой'],[/ey/g,'ей'],[/igh/g,'ай']];
      rules.forEach(([pattern,value])=>w=w.replace(pattern,value));
      const map={a:'а',b:'б',c:'к',d:'д',e:'е',f:'ф',g:'г',h:'х',i:'и',j:'дж',k:'к',l:'л',m:'м',n:'н',o:'о',p:'п',q:'к',r:'р',s:'с',t:'т',u:'у',v:'в',w:'у',x:'кс',y:'и',z:'з'};
      w=w.replace(/c(?=[eiy])/g,'s');
      w=w.replace(/[a-z]/g,ch=>map[ch]||ch);
      return w.charAt(0).toLocaleUpperCase('ru')+w.slice(1);
    };
    return cleaned.split(/\s+/).map(word=>known[word.toLowerCase()]||(/[a-z]/i.test(word)?transliterate(word):word)).join(' ');
  }
  function eventFrom(raw,league){
    const comp=raw.competitions?.[0],sides=comp?.competitors||[];
    const home=sides.find(x=>x.homeAway==='home')||sides[0],away=sides.find(x=>x.homeAway==='away')||sides[1];
    if(!home||!away||!raw.date)return null;
    const status=comp?.status||raw.status||{},type=status.type||{};
    return{id:league.path+':'+raw.id,rawId:raw.id,date:raw.date,day:localDateKey(raw.date),league:league.name,country:league.country,flag:league.flag,kind:league.kind,
      home:{id:home.team?.id||null,name:russianTeamName(home.team?.displayName||home.team?.name||'Хозяева'),logo:home.team?.logo,score:home.score,record:home.records?.[0]?.summary||home.record?.summary||null},
      away:{id:away.team?.id||null,name:russianTeamName(away.team?.displayName||away.team?.name||'Гости'),logo:away.team?.logo,score:away.score,record:away.records?.[0]?.summary||away.record?.summary||null},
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
    // Historical timezone edge and the rest of the week are fetched quietly in the background.
    await runBatch(laterJobs,6,false);
    state.fetching=false;
    state.error=state.events.length===0&&failures===todayJobs.length+laterJobs.length;
    state.updated=new Date();
    $('updated-at').textContent=state.error?'ИСТОЧНИК ВРЕМЕННО НЕДОСТУПЕН':'ОБНОВЛЕНО '+state.updated.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    const visibleNow=filtered().map(e=>e.id).join('|');
    if(visibleNow!==lastRenderedVisibleIds)renderPreservingViewport();
  }
  let lastRenderedVisibleIds='';
  function filtered(){
    return state.events.filter(e=>{
      if(state.sport!=='all'&&e.kind!==state.sport)return false;
      if(state.date!=='all'&&e.day!==(state.date==='today'?days[0]:state.date))return false;
      if(state.country!=='all'&&e.country!==state.country)return false;
      if(state.league!=='all'&&e.league!==state.league)return false;
      if(state.status==='live'&&!e.live)return false;
      if(state.status==='upcoming'&&(e.live||e.completed))return false;
      if(state.status==='finished'&&!e.completed)return false;
      if(state.search&&!([e.home.name,e.away.name,e.league,e.country].join(' ').toLocaleLowerCase('ru').includes(state.search.toLocaleLowerCase('ru'))))return false;
      return true;
    }).sort((a,b)=>{const diff=new Date(a.date)-new Date(b.date);return state.sort==='desc'?-diff:diff;});
  }
  function populateFilters(){
    const visible=LEAGUES.filter(l=>state.sport==='all'||l.kind===state.sport);
    const countries=[...new Set(visible.map(l=>l.country))].sort((a,b)=>a.localeCompare(b,'ru'));
    const leagues=visible.filter(l=>state.country==='all'||l.country===state.country);
    const c=$('country-filter'),l=$('league-filter'),oldC=state.country,oldL=state.league;
    c.innerHTML='<option value="all">Все страны</option>'+countries.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');
    if(countries.includes(oldC)||oldC==='all')c.value=oldC;else state.country=c.value='all';
    l.innerHTML='<option value="all">Все турниры</option>'+leagues.map(x=>'<option value="'+esc(x.name)+'">'+esc(x.name)+'</option>').join('');
    if(leagues.some(x=>x.name===oldL)||oldL==='all')l.value=oldL;else state.league=l.value='all';
  }
  function renderDates(){
    $('date-strip').innerHTML='<button class="date-chip '+(state.date==='all'?'active':'')+'" data-date="all"><small>все</small><b>7</b><small>дней</small></button>'+days.map((k,i)=>{
      const d=dateFromKey(k),active=state.date===(i===0?'today':k);
      return'<button class="date-chip '+(active?'active ':'')+(i===0?'today':'')+'" data-date="'+(i===0?'today':k)+'"><small>'+(i===0?'сегодня':dayNames[d.getDay()])+'</small><b>'+d.getDate()+'</b><small>'+monthNames[d.getMonth()].slice(0,3)+'</small></button>';
    }).join('');
    const a=dateFromKey(days[0]),b=dateFromKey(days[6]);$('week-label').textContent=a.getDate()+' '+monthNames[a.getMonth()].slice(0,3)+' — '+b.getDate()+' '+monthNames[b.getMonth()].slice(0,3);
  }
  function teamMarkup(t,score,show){
    return'<div class="team">'+(t.logo?'<img src="'+esc(t.logo)+'" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">':'<span style="width:18px;flex:0 0 18px"></span>')+'<span class="team-name">'+esc(t.name)+'</span>'+(show?'<span class="team-score">'+esc(score??'—')+'</span>':'')+'</div>';
  }
  function card(e){
    const date=new Date(e.date);
    const time=date.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',hour12:false});
    const upcoming=!e.live&&!e.completed;
    const has=e.live||e.completed||e.home.score!=null||e.away.score!=null;
    const period=e.kind==='hockey'?(e.period?e.period+'-й период':''):'';
    const clock=e.live?(e.displayClock||e.detail||'Идёт матч'):'';
    const team=(t,side)=>'<div class="match-team match-team-'+side+'">'+(t.logo?'<img src="'+esc(t.logo)+'" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">':'<span class="team-logo-placeholder">'+esc((t.name||'?').slice(0,1))+'</span>')+'<b>'+esc(t.name)+'</b></div>';
    const score=upcoming?'<strong class="match-score upcoming-score">'+time+'</strong>':has?'<strong class="match-score">'+esc(e.home.score??'—')+'<i>:</i>'+esc(e.away.score??'—')+'</strong>':'<strong class="match-score upcoming-score">—</strong>';
    const stateMarkup=e.live?'<span class="match-state live"><i></i><b>LIVE</b><small>'+esc(clock)+(period?' · '+esc(period):'')+'</small></span>':e.completed?'<span class="match-state"><b>ЗАВЕРШЁН</b></span>':'';
    return '<article class="match-card '+(e.live?'is-live':'')+(upcoming?' is-upcoming':'')+(!upcoming?' is-disabled':'')+'" data-match-id="'+esc(e.id)+'"'+(upcoming?' tabindex="0" role="button" aria-label="Открыть прогноз: '+esc(e.home.name)+' — '+esc(e.away.name)+'"':' aria-disabled="true"')+'>'+
       (stateMarkup?'<div class="match-card-top">'+stateMarkup+'</div>':'')+
      '<div class="matchup">'+team(e.home,'home')+'<div class="match-center">'+score+'</div>'+team(e.away,'away')+'</div>'+
      '<div class="match-card-bottom"><span>'+(e.kind==='hockey'?'ХОККЕЙ':'ФУТБОЛ')+' <i>·</i> '+esc(e.league)+'</span><b>ПРОГНОЗ И АНАЛИЗ <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></b></div>'+
      '</article>';
  }
  function countryFlag(l){
    const flags={ENG:'gb',ESP:'es',GER:'de',ITA:'it',FRA:'fr',NED:'nl',POR:'pt',BEL:'be',TUR:'tr',SCO:'gb',RUS:'ru',USA:'us',MEX:'mx',BRA:'br',ARG:'ar',KSA:'sa',UEFA:'eu'};
    if(l.flag==='NHL')return '<span class="flag-pair"><img src="https://flagcdn.com/w40/us.png" alt="США" loading="lazy"><img src="https://flagcdn.com/w40/ca.png" alt="Канада" loading="lazy"></span>';
    const code=flags[l.flag];return code?'<img src="https://flagcdn.com/w40/'+code+'.png" alt="'+esc(l.country)+'" loading="lazy">':'<span>—</span>';
  }
  function renderLeagueCatalog(){
    const available=LEAGUES.filter(l=>state.sport==='all'||l.kind===state.sport).filter(l=>state.country==='all'||l.country===state.country);
    const chosenDay=state.date==='today'?days[0]:state.date;
    const cards=available.map(l=>{
      const fixtures=state.events.filter(e=>e.league===l.name&&e.country===l.country&&e.kind===l.kind&&
        (state.date==='all'?true:e.day===chosenDay)&&
        (state.status==='live'?e.live:true));
      return {...l,count:fixtures.length};
    }).filter(l=>l.count>0);
    const allCount=state.events.filter(e=>(state.sport==='all'||e.kind===state.sport)&&(state.date==='all'||e.day===(state.date==='today'?days[0]:state.date))&&(state.status!=='live'||e.live)&&(!state.search||[e.home.name,e.away.name,e.league,e.country].join(' ').toLocaleLowerCase('ru').includes(state.search.toLocaleLowerCase('ru')))).length;
    const groups=new Map();cards.forEach(l=>{if(!groups.has(l.country))groups.set(l.country,[]);groups.get(l.country).push(l);});
    $('league-catalog').innerHTML='<div class="catalog-heading"><div><span class="section-topline">ВЫБЕРИ ЧЕМПИОНАТ</span><h2>Турниры</h2><p>Показаны только турниры с матчами на выбранную дату.</p></div><span class="catalog-total">'+cards.length+' турниров</span></div>'+
      '<button class="league-card all-leagues-card" data-all-leagues="true"><span class="league-emblem all-leagues-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg></span><span class="league-card-copy"><b>Все турниры</b><small>Матчи всех чемпионатов</small></span><span class="league-card-count">'+allCount+'</span><span class="league-card-arrow">›</span></button>'+
      (cards.length?Array.from(groups.entries()).map(([country,list])=>'<section class="catalog-country"><h3>'+esc(country)+'</h3><div class="catalog-grid">'+list.map(l=>'<button class="league-card" data-league="'+esc(l.name)+'" data-country="'+esc(l.country)+'" data-kind="'+l.kind+'"><span class="league-emblem country-flag" aria-hidden="true">'+countryFlag(l)+'</span><span class="league-card-copy"><b>'+esc(l.name)+'</b><small>'+esc(l.country)+'</small></span><span class="league-card-count">'+l.count+'</span><span class="league-card-arrow">›</span></button>').join('')+'</div></section>').join(''):(state.loading||state.fetching?'<div class="loading"><span class="spinner"></span><b>Загружаем турниры</b><small>Ищем матчи на выбранную дату.</small></div>':'<div class="empty"><b>На эту дату матчей нет</b><small>Выбери другой день или вид спорта.</small></div>'));
  }
  let lastAnimatedViewState='';
  function render(){
    const viewSignature=[state.view,state.sport,state.status,state.date,state.league,state.country,state.search].join('|');
    const shouldAnimate=!!lastAnimatedViewState&&viewSignature!==lastAnimatedViewState;
    lastAnimatedViewState=viewSignature;
    renderDates();
    const catalog=$('league-catalog'),heading=$('matches-heading'),matches=$('matches');
    catalog.hidden=state.view!=='leagues';heading.hidden=state.view!=='matches';matches.hidden=state.view!=='matches';if(shouldAnimate){const target=state.view==='leagues'?catalog:matches;target.classList.remove('view-transition-in');void target.offsetWidth;target.classList.add('view-transition-in');}document.querySelectorAll('.view-switch').forEach(b=>{const active=b.dataset.view===state.view;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    if(state.view==='leagues'){renderLeagueCatalog();}
    document.querySelectorAll('.sport-tab').forEach(b=>b.classList.toggle('active',b.dataset.sport===state.sport));
    const liveButton=document.querySelector('.sport-live-tab');if(liveButton){liveButton.classList.toggle('active',state.status==='live');liveButton.setAttribute('aria-pressed',String(state.status==='live'));}
    const activeFilters=state.country!=='all'||state.league!=='all';$('filter-details').classList.toggle('has-filter',activeFilters);$('filter-count').textContent=activeFilters?'· '+(Number(state.country!=='all')+Number(state.league!=='all')):'';$('filter-count').hidden=!activeFilters;
    $('dashboard-live').textContent=state.events.filter(e=>e.live).length;
    $('total-count').textContent=state.events.length;
    $('saved-count').textContent=state.saved.length;
    $('clear-search').hidden=!state.search;
    $('search-wrap').classList.toggle('has-query',!!state.search);
    if(state.view==='leagues')return;
    const events=filtered();
    if(!events.length&&(state.loading||state.fetching)){$('matches').innerHTML='<div class="loading"><span class="spinner"></span><b>Пожалуйста, подождите</b><small>Загружаем матчи по выбранным параметрам. Это может занять несколько секунд.</small><span class="loading-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';$('match-count').textContent='…';return;}
    if(!events.length&&state.error){$('matches').innerHTML='<div class="error"><b>Не удалось загрузить матчи</b><small>Источник временно не отвечает. Проверьте подключение и повторите попытку.</small><button class="retry" id="retry">Повторить</button></div>';$('match-count').textContent='—';return;}
    $('match-count').textContent=events.length+' '+(events.length===1?'матч':events.length<5?'матча':'матчей');
    if(!events.length){const msg=state.status==='live'?'Сейчас нет матчей в прямом эфире':'По этим параметрам матчей нет';$('matches').innerHTML='<div class="empty"><span class="empty-icon">◷</span><b>'+msg+'</b><small>Измени дату или фильтры — покажем другие матчи.</small></div>';return;}
    const groups=new Map();events.forEach(e=>{if(!groups.has(e.day))groups.set(e.day,[]);groups.get(e.day).push(e);});
    $('matches').innerHTML=Array.from(groups.entries()).map(([day,items])=>{
      const d=dateFromKey(day),byLeague=new Map();items.forEach(e=>{if(!byLeague.has(e.league))byLeague.set(e.league,[]);byLeague.get(e.league).push(e);});
      const heading=day===days[0]?'Сегодня':fullDay(d);
      const html=Array.from(byLeague.entries()).map(([name,list])=>'<div class="league-label"><img class="flag-img" src="https://flagcdn.com/w40/'+({ENG:'gb',ESP:'es',GER:'de',ITA:'it',FRA:'fr',NED:'nl',POR:'pt',BEL:'be',TUR:'tr',SCO:'gb',RUS:'ru',USA:'us',MEX:'mx',BRA:'br',ARG:'ar',KSA:'sa',UEFA:'eu',NHL:'us'}[list[0].flag]||'un')+'.png" alt="" loading="lazy">'+esc(list[0].country)+' · '+esc(name)+'<small>'+list.length+' матча</small></div>'+list.map(card).join('')).join('');
      return'<section class="day-group"><h3 class="day-title">'+esc(heading)+'</h3>'+html+'</section>';
    }).join('');
    lastRenderedVisibleIds=events.map(e=>e.id).join('|');
  }
  // Keep the calendar and filter rail pinned to the same viewport position
  // when a date/status change replaces a match list of a different height.
  let viewportRestoreFrame=0;
  function renderPreservingViewport(){
    const anchor=$('.sticky-match-controls');
    const before=anchor?.getBoundingClientRect().top??0;
    const previousY=window.scrollY;
    render();
    cancelAnimationFrame(viewportRestoreFrame);
    viewportRestoreFrame=requestAnimationFrame(()=>{
      if(!anchor?.isConnected)return;
      const after=anchor.getBoundingClientRect().top;
      const delta=after-before;
      if(Math.abs(delta)>1){
        window.scrollTo({top:Math.max(0,previousY+delta),left:0,behavior:'auto'});
      }
    });
  }
  async function refreshLiveScores(){
    if(document.visibilityState==='hidden'||state.loading||state.liveRefreshing)return;
    state.liveRefreshing=true;
    // Check today and yesterday to catch fixtures around ESPN/device timezone boundaries.
    const now=new Date(),dateKeys=[dateKey(now)];
    const yesterday=new Date(now);yesterday.setDate(yesterday.getDate()-1);dateKeys.push(dateKey(yesterday));
    const jobs=LEAGUES.flatMap(league=>dateKeys.map(day=>({league,day})));
    // Use the same primary + fallback ESPN hosts as the initial fixture load.
    // A temporary outage of the first host must not silently stop live-score updates.
    const results=await limitedMap(jobs,16,job=>fetchLeagueDay(job));
    let ok=0;const updates=new Map();for(const result of results)if(Array.isArray(result)){ok++;for(const e of result)updates.set(e.id,e);}
    if(!ok){$('updated-at').textContent='НЕТ СВЯЗИ С ИСТОЧНИКОМ РЕЗУЛЬТАТОВ';state.liveRefreshing=false;return;}
    const beforeVisible=filtered().map(e=>e.id).join('|');
    const merged=new Map(state.events.map(e=>[e.id,e]));
    for(const[id,e]of updates)merged.set(id,{...merged.get(id),...e});
    state.events=Array.from(merged.values()).sort((a,b)=>new Date(a.date)-new Date(b.date));
    const afterVisible=filtered().map(e=>e.id).join('|');
    state.liveUpdated=new Date();$('updated-at').textContent='ОБНОВЛЕНИЕ СЧЁТА · '+state.liveUpdated.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    state.liveRefreshing=false;
    if(beforeVisible!==afterVisible){renderPreservingViewport();return;}
    // Update only changing match fields. Keep card and logo DOM nodes mounted to avoid flicker/jumps.
    for(const event of updates.values()){
      const node=document.querySelector('[data-match-id="'+CSS.escape(event.id)+'"]');
      if(!node)continue;
      const fresh=document.createElement('div');fresh.innerHTML=card(event);
      const next=fresh.firstElementChild;if(!next)continue;
      const upcoming=!event.live&&!event.completed;
      node.classList.toggle('is-live',event.live);
      node.classList.toggle('is-disabled',!upcoming);
      if(upcoming){node.setAttribute('tabindex','0');node.setAttribute('role','button');node.removeAttribute('aria-disabled');}
      else{node.removeAttribute('tabindex');node.removeAttribute('role');node.setAttribute('aria-disabled','true');}
      const oldTime=node.querySelector('.match-time'),newTime=next.querySelector('.match-time');
      if(oldTime&&newTime&&oldTime.textContent!==newTime.textContent)oldTime.textContent=newTime.textContent;
      const oldState=node.querySelector('.match-state'),newState=next.querySelector('.match-state');
      if(oldState&&newState&&oldState.outerHTML!==newState.outerHTML)oldState.replaceWith(newState);
      else if(!oldState&&newState)node.querySelector('.match-card-top')?.append(newState);
      const oldScore=node.querySelector('.match-score'),newScore=next.querySelector('.match-score');
      if(oldScore&&newScore&&oldScore.outerHTML!==newScore.outerHTML)oldScore.replaceWith(newScore);
    }
    $('dashboard-live').textContent=state.events.filter(e=>e.live).length;
  }
  function resetFilters(){state.country='all';state.league='all';state.search='';$('search').value='';populateFilters();render();$('filter-details').open=false;}
  function renderTelegramProfile(){
    const user=tg?.initDataUnsafe?.user;
    const name=[user?.first_name,user?.last_name].filter(Boolean).join(' ').trim()||'Пользователь Telegram';
    $('profile-name').textContent=name;
    $('profile-username').textContent=user?.username?'@'+user.username:'';
    const initials=name.split(/\\s+/).slice(0,2).map(x=>x[0]).join('').toLocaleUpperCase('ru')||'?';
    $('profile-initials').textContent=initials;
    const photo=$('profile-photo');
    if(user?.photo_url){
      photo.onload=()=>{photo.hidden=false;$('profile-initials').hidden=true;};
      photo.onerror=()=>{photo.hidden=true;$('profile-initials').hidden=false;};
      photo.src=user.photo_url;
    }else{photo.hidden=true;$('profile-initials').hidden=false;}
  }
  function showPage(page){
    const pages={schedule:$('schedule-page'),forecasts:$('forecasts-page'),profile:$('profile-page')};
    Object.entries(pages).forEach(([key,node])=>{if(key===page){node.hidden=false;node.classList.remove('page-enter');void node.offsetWidth;node.classList.add('page-enter');}else node.hidden=true;});
    document.querySelectorAll('.bottom-nav-item').forEach(button=>{
      const active=button.dataset.page===page;
      button.classList.toggle('active',active);
      if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
    if(page==='profile')renderTelegramProfile();
    if(page==='forecasts')renderSaved();
    window.scrollTo({top:0,behavior:'smooth'});
  }
  document.querySelector('.bottom-nav').addEventListener('click',event=>{
    const button=event.target.closest('[data-page]');
    if(button)showPage(button.dataset.page);
  });
  const adminUserId=Number(tg?.initDataUnsafe?.user?.id||0);
  const unabatedAdmin=$('unabated-admin');
  if(unabatedAdmin&&adminUserId===8547252242){
    unabatedAdmin.hidden=false;
    const saveButton=$('unabated-save');
    saveButton?.addEventListener('click',()=>{
      const apiKey=$('unabated-key')?.value?.trim()||'';
      const status=$('unabated-status');
      if(!apiKey){status.textContent='Вставь новый API-ключ.';return;}
      const serverless=tg?.Serverless;
      if(!serverless?.call){status.textContent='Serverless API недоступен. Открой приложение внутри Telegram.';return;}
      saveButton.disabled=true;status.textContent='Сохраняю ключ на сервере…';
      serverless.call('setupUnabated',{apiKey},(err,result)=>{
        $('unabated-key').value='';
        if(err||!result?.ok){status.textContent='Не удалось сохранить ключ: '+(result?.error||err?.message||'ошибка сервера');saveButton.disabled=false;return;}
        status.textContent='Ключ сохранён. Проверяю доступные лиги…';
        serverless.call('getUnabatedLeagues',{},(leagueErr,leagueResult)=>{
          saveButton.disabled=false;
          if(leagueErr||!leagueResult?.ok){status.textContent='Ключ сохранён, но проверка не прошла: '+(leagueResult?.error||leagueErr?.message||'ошибка источника');return;}
          const names=(leagueResult.leagues||[]).map(x=>x.fullName||x.name).filter(Boolean);
          status.textContent='Подключено. Доступно лиг: '+names.length+(names.length?' — '+names.slice(0,8).join(', '):'');
        });
      });
    });
  }
  renderTelegramProfile();
  renderSaved();
  $('saved-list').addEventListener('click',ev=>{const b=ev.target.closest('[data-remove-saved]');if(!b)return;state.saved=state.saved.filter(x=>x.id!==b.dataset.removeSaved);persistSaved();renderSaved();});
  $('clear-saved').addEventListener('click',()=>{if(!state.saved.length)return;state.saved=[];persistSaved();renderSaved();});
  const stickyControls=document.querySelector('.sticky-match-controls');
  const collapseButton=$('controls-collapse');
  collapseButton?.addEventListener('click',()=>{const collapsed=stickyControls.classList.toggle('is-collapsed');collapseButton.setAttribute('aria-expanded',String(!collapsed));collapseButton.setAttribute('aria-label',collapsed?'Развернуть панель':'Свернуть панель');collapseButton.title=collapsed?'Развернуть панель':'Свернуть панель';stickyControls.classList.add('panel-motion');});
  const updateStickyDensity=()=>{
    if(!stickyControls)return;
    const compact=window.scrollY>150;
    stickyControls.classList.toggle('is-compact',compact);
    if(!compact)stickyControls.classList.remove('search-expanded');
  };
  window.addEventListener('scroll',updateStickyDensity,{passive:true});
  updateStickyDensity();
  $('refresh').addEventListener('click',loadFixtures);
  $('league-catalog').addEventListener('click',e=>{const all=e.target.closest('[data-all-leagues]');if(all){state.league='all';state.country='all';state.view='matches';populateFilters();const y=window.scrollY;render();requestAnimationFrame(()=>window.scrollTo({top:y,behavior:'auto'}));return;}const b=e.target.closest('[data-league]');if(!b)return;state.league=b.dataset.league;state.country=b.dataset.country;state.sport=b.dataset.kind;populateFilters();state.view='matches';const y=window.scrollY;render();requestAnimationFrame(()=>window.scrollTo({top:y,behavior:'auto'}));});
  $('view-switcher').addEventListener('click',e=>{const button=e.target.closest('[data-view]');if(!button||button.dataset.view===state.view)return;const y=window.scrollY;state.view=button.dataset.view;state.country='all';state.league='all';state.search='';$('search').value='';state.status='all';populateFilters();$('filter-details').open=false;render();requestAnimationFrame(()=>window.scrollTo({top:y,behavior:'auto'}));});

  $('search-expand').addEventListener('click',()=>{stickyControls.classList.add('search-expanded');$('search').focus();});
  $('sort-toggle').addEventListener('click',()=>{state.sort=state.sort==='asc'?'desc':'asc';const b=$('sort-toggle');b.classList.toggle('descending',state.sort==='desc');b.setAttribute('aria-label',state.sort==='asc'?'Сортировка: сначала ранние':'Сортировка: сначала поздние');b.title=state.sort==='asc'?'Сначала ранние':'Сначала поздние';renderPreservingViewport();});

  document.querySelectorAll('.sport-tab').forEach(b=>b.addEventListener('click',()=>{state.sport=b.dataset.sport;state.country='all';state.league='all';populateFilters();renderPreservingViewport();}));
  document.querySelector('.sport-live-tab')?.addEventListener('click',()=>{state.status=state.status==='live'?'all':'live';if(state.status==='live')state.date='all';renderPreservingViewport();});
  $('date-strip').addEventListener('click',e=>{const b=e.target.closest('[data-date]');if(!b)return;state.date=b.dataset.date;renderPreservingViewport();});
  $('country-filter').addEventListener('change',e=>{state.country=e.target.value;state.league='all';populateFilters();render();});
  $('league-filter').addEventListener('change',e=>{state.league=e.target.value;render();});
  let searchTimer=null;
  $('search').addEventListener('input',e=>{state.search=e.target.value.trim();clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(state.view==='matches')render();else renderLeagueCatalog();},140);});
  $('search').addEventListener('blur',()=>{if(!state.search)stickyControls.classList.remove('search-expanded');});
  $('clear-search').addEventListener('click',()=>{$('search').value='';state.search='';render();$('search').focus();});
  ['reset-filters','reset-filters-inline'].forEach(id=>$(id).addEventListener('click',resetFilters));
  $('matches').addEventListener('click',ev=>{if(ev.target.id==='retry'){loadFixtures();return;}const card=ev.target.closest('[data-match-id]');if(!card||card.classList.contains('is-disabled'))return;const match=state.events.find(x=>x.id===card.dataset.matchId);if(match&&!match.live&&!match.completed)openForecast(match);});$('matches').addEventListener('keydown',ev=>{if((ev.key==='Enter'||ev.key===' ')&&ev.target.matches('[data-match-id]')&&!ev.target.classList.contains('is-disabled')){ev.preventDefault();const match=state.events.find(x=>x.id===ev.target.dataset.matchId);if(match&&!match.live&&!match.completed)openForecast(match);}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshLiveScores();});
  loadFixtures();
})();