// Cybersport.ru publishes its match calendar in Moscow time. Scores are maps.
export const matchDay=(now,i=0)=>new Date(now+10800000+i*86400000).toISOString().slice(0,10);
export function unpack(page,day,now){
  if(!Array.isArray(page?.data)||!Array.isArray(page.included)&&page.data.length)throw Error('Missing calendar');
  const entities=new Map((page.included||[]).map(o=>[o.type+':'+o.id,o]));
  const lookup=(o,key)=>{
    const ref=o?.relationships?.[key]?.data;
    return entities.get(ref?.type+':'+ref?.id);
  };
  function side(p){
    const t=lookup(p,'team'),player=lookup(p,'player'),info=t?.attributes;
    const name=info?.title||player?.attributes?.nickname||p?.attributes?.custom;
    const score=p?.attributes?.matchScore;
    return {id:t?'ct'+t.id:player?'cp'+player.id:'',
      name:typeof name==='string'&&name?name.slice(0,128):'Участник уточняется',
      logo:/^[\w-]+\/[\w.-]+$/.test(info?.logo)?'https://images.cybersport.ru/images/team-list-logo/plain/'+info.logo:'',
      score:/^\d{1,2}$/.test(score)?String(score):null};
  }
  const rows=[];
  for(const game of page.data){
    const a=game.attributes,discipline=({'21':'dota2','22':'cs2'})[game.relationships?.discipline?.data?.id];
    if(!discipline||a?.isHidden||a?.isReplay||a?.date!==day||!/^\d+$/.test(game.id)||!/^\d\d:\d\d$/.test(a.time))continue;
    const kick=Date.parse(day+'T'+a.time+':00+03:00');
    if(!Number.isFinite(kick))continue;
    const home=side(lookup(game,'participant1')),away=side(lookup(game,'participant2'));
    const stage=lookup(game,'stage'),completed=!!a.isFinished;
    const live=!completed&&kick<=now&&now-kick<36000000&&(home.score!=null||away.score!=null);
    if(!completed&&!live&&kick<now-36000000)continue;
    if(!completed&&!live)home.score=away.score=null;
    const format=/^bestOf(\d+)$/i.exec(a.format)?.[1];
    const country=discipline==='cs2'?'CS2':'Dota 2';
    rows.push({kind:'esports',discipline,country,competitionId:discipline+'-'+(stage?.id||'other'),
      league:String(stage?.attributes?.title||stage?.attributes?.mediumTitle||country).slice(0,150),
      home,away,rawId:String(game.id),id:'esports/'+discipline+':'+game.id,date:new Date(kick).toISOString(),
      live,completed,detail:format?'BO'+format:'',state:completed?'post':live?'in':'pre'});
  }
  return rows;
}
export async function collectDay(fetcher,day,now){
  const result=new Map();
  for(let offset=0;offset<500;offset+=100){
    const url='https://www.cybersport.ru/api/matches?filter%5Bdate%5D='+day+'&page%5Blimit%5D=100'+(offset?'&page%5Boffset%5D='+offset:'');
    const response=await fetcher(url);
    if(!response.ok)throw Error('Schedule '+response.status);
    const page=await response.json(),before=result.size;
    for(const row of unpack(page,day,now))result.set(row.id,row);
    if(page.data.length<100||offset&&before===result.size)break;
  }
  return {day,created:now,rows:[...result.values()]};
}
