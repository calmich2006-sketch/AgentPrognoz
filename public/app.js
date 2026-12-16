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
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+i);return dateKey(d);});
