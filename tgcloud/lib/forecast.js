function recordRate(value,football){
  if(!value)return null;
  const nums=String(value).match(/\d+/g)?.map(Number)||[];
  if(nums.length<2)return null;
  // ESPN soccer records are wins, draws, losses. NHL records put losses second.
  const [w,second,third=0]=nums,total=w+second+third;
  const d=football&&nums.length===3?second:third;
  return total?((w+d*.5)/total):null;
}
function poisson(lambda,k){return Math.exp(-lambda)*Math.pow(lambda,k)/factorial(k);}
function factorial(n){let v=1;for(let i=2;i<=n;i++)v*=i;return v;}
function buildForecast(e){
  const rate=t=>{
    let season=recordRate(t.record,e.kind==='football');
    if(e.kind==='hockey'&&season!=null){
      const split=recordRate(t.venue,false);
      const n=(String(t.venue||'').match(/\d+/g)||[]).reduce((s,v)=>s+Number(v),0);
      if(split!==null&&n>=3)season+=(split-season)*.45*n/(n+10);
    }
    if(e.kind!=='football'||!/^([WDL]){3,5}$/.test(t.form||''))return season;
    const recent=[...t.form].reduce((sum,r)=>sum+(r==='W'?1:r==='D' ? .5 : 0),0)/t.form.length;
    return season===null?recent:.75*season+.25*recent;
  };
  const hr=rate(e.home),ar=rate(e.away),hasForm=hr!==null&&ar!==null;
  const strength=(v)=>Math.max(.72,Math.min(1.3,1+(v-.5)*.48));
  const homeFactor=hasForm?strength(hr)/((strength(hr)+strength(ar))/2):1;
  const awayFactor=hasForm?strength(ar)/((strength(hr)+strength(ar))/2):1;
  const baseHome=e.kind==='hockey'?3.05:1.45,baseAway=e.kind==='hockey'?2.75:1.15;
  const lh=baseHome*homeFactor,la=baseAway*awayFactor;
  return {hasForm,lambda:[lh,la]};
}

function recentRates(data,e){
  const rates=[];
  for(const t of [e.home,e.away]){
    const team=data.lastFiveGames?.find(x=>String(x.team?.id)===String(t.id));
    const games=(team?.events||[]).filter(g=>Date.parse(g.gameDate)<Math.min(Date.now(),Date.parse(e.date))&&
      [g.homeTeamId,g.awayTeamId].some(id=>String(id)===String(t.id))&&/^[WDL]/.test(g.gameResult)&&[g.homeTeamScore,g.awayTeamScore].every(v=>/^\d+$/.test(String(v))));
    if(games.length<3)return null;
    const points=games.sort((a,b)=>Date.parse(b.gameDate)-Date.parse(a.gameDate)).slice(0,5).map(g=>{
      const home=String(g.homeTeamId)===String(t.id);
      return [Number(home?g.homeTeamScore:g.awayTeamScore),Number(home?g.awayTeamScore:g.homeTeamScore)];
    });
    rates.push([0,1].map(i=>points.reduce((s,p,k)=>s+.85**k*Math.min(p[i],e.kind==='hockey'?8:5),0)/points.reduce((s,_,k)=>s+.85**k,0)));
  }
  return [(rates[0][0]+rates[1][1])/2,(rates[1][0]+rates[0][1])/2];
}
// Static pre-match probabilities. Never use a pre-match snapshot during play.

function leagueMarkets(e,leagueData){
 if(!leagueData||e.live||e.snapshot||e.kind!=='football')return null;
 const row=leagueData.events?.[e.rawId],now=Date.now();
 if(!row||Date.parse(row.kick)!==Date.parse(e.date)||now>=Date.parse(e.date))return null;
 if(!(Date.parse(leagueData.created)>now-36*3600000&&Date.parse(leagueData.through)>now-8*86400000))return null;
 return row.markets;
}

const statNames={corners:'Угловые',yellow:'Жёлтые карточки',sot:'Удары в створ'};
function statMarkets(e,statData){
  const now=Date.now(),kick=Date.parse(e.date),created=Date.parse(statData?.created);
  if(e.kind!=='football'||e.live||e.snapshot||e.completed||!e.home.id||!e.away.id||e.home.id===e.away.id||
     !(kick>now&&kick<now+14*86400000&&created<=now+300000&&created>now-36*3600000))return [];
  const league=e.competitionId?statData.leagues?.[e.competitionId]:
    Object.values(statData.leagues||{}).find(l=>e.id?.startsWith('soccer/'+l.slug+':'));
  const out=[];
  for(const [family,name] of Object.entries(statNames)){
    const row=league?.markets?.[family],through=Date.parse(row?.through);
    if(!(through<=created&&through>now-10*86400000)||!Array.isArray(row.lines))continue;
    const h=row.teams?.[e.home.id]?.[0],a=row.teams?.[e.away.id]?.[1];
    if(!Number.isFinite(h)||!Number.isFinite(a))continue;
    row.lines.forEach((line,i)=>{
      const base=row.base?.[i];
      if(!Number.isFinite(base)||!(line>0&&line%1===.5))return;
      const over=1/(1+Math.exp(-(base+h+a)));
      const probability=Math.max(over,1-over);
      if(probability>=.56&&Math.round(100/probability)>150)
        out.push({family,name,line,over:over>.5,probability,
          samples:[row.recent?.[e.home.id]?.[0],row.recent?.[e.away.id]?.[1]],
          baseline:1/(1+Math.exp(-(over>.5?base:-base)))});
    });
  }
  return out;
}

function prices(comp,e){
  const out=[];
  for(const row of comp.odds||[]){
    const book=row?.provider?.name;
    if(!book||row.suspended||e.live&&row.isLive!==true||!e.live&&row.isLive===true)continue;
    for(const [market,keys] of [['moneyline',['home','draw','away']],['total',['over','under']],['pointSpread',['home','away']]]){
      // NHL moneyline includes overtime. Only use regulation markets here.
      if(e.kind==='hockey'&&row.regulationOnly!==true)continue;
      for(const key of keys){
        const values=row[market]?.[key];
        const q=e.live?values?.live:(values?.current||values?.close);
        if(!q||q.suspended)continue;
        const american=Number(String(q.odds).replace('−','-'));
        const dec=Math.round((american>=100?1+american/100:american<=-100?1-100/american:0)*100)/100;
        const line=Number(String(q.line).replace(/^[ou]/i,''));
        if(dec<=1||!Number.isFinite(dec)||market==='total'&&!(line>0&&line%1===.5))continue;
        if(market==='pointSpread'&&(!Number.isFinite(line)||Math.abs(line)%1!==.5))continue;
        out.push({key:market==='pointSpread'?key+'Spread':key,book,dec,line:market==='moneyline'?null:line});
      }
    }
  }
  return out;
}
// The scorer and the opposing defence are fitted jointly. Smaller effective
// samples receive less weight than full seasons, especially after promotion.
export function adjustedRates(e,data){
  const created=Date.parse(data?.created),kick=Date.parse(e.date),now=Date.now();
  if(e.kind!=='football'||e.live||e.completed||e.snapshot||!(kick>now&&created<kick&&created>now-36*3600000&&created<=now+300000))return null;
  const fit=data.leagues?.[e.competitionId]?.attack,through=Date.parse(fit?.through);
  if(!(through<=created-10800000&&through>now-35*86400000))return null;
  const h=fit.teams?.[e.home.id],a=fit.teams?.[e.away.id];
  if(![h,a].every(v=>v?.length===5&&v.every(Number.isFinite)&&v[4]>=3)||fit.base?.length!==2||!fit.base.every(Number.isFinite))return null;
  const [pace,venue]=fit.base;
  const rate=z=>Math.min(4.5,Math.max(.22,Math.exp(z)));
  return {rates:[rate(pace+venue+h[0]+a[1]+h[2]-a[3]),rate(pace-venue+a[0]+h[1]-a[2]+h[3])],
          weight:Math.min(.92,.56+.026*Math.min(h[4],a[4]))};
}
function predictions(e,leagueData,statData){
  const hockey=e.kind==='hockey',a=e.live?Number(e.home.score)||0:0,b=e.live?Number(e.away.score)||0:0;
  const clock=String(e.displayClock||e.detail).match(/(\d+)(?::(\d+))?/);
  const elapsed=hockey&&clock&&e.period?e.period*20-Number(clock[1])-Number(clock[2]||0)/60:
    /half.?time|^HT$/i.test(e.detail)?45:Number(clock?.[1]||0);
  const left=e.live?Math.max(.01,Math.min(1,1-elapsed/(hockey?60:90))):1;
  const model=buildForecast(e);
  const fit=adjustedRates(e,statData);
  const [x,y]=model.lambda.map((v,i)=>{
    const recent=e.rates?.length===2&&Number.isFinite(e.rates[i])&&e.rates[i]>=0 ? .7*v+.3*e.rates[i]:v;
    return (fit?recent*(1-fit.weight)+fit.rates[i]*fit.weight:recent)*left;
  });
  const grid=[];
  for(let i=0;i<18;i++)for(let j=0;j<18;j++)grid.push({h:a+i,g:b+j,p:poisson(x,i)*poisson(y,j)});
  const quotes=e.prices||[];
  const calibrated=leagueMarkets(e,leagueData);
  // Apply the three-way prior to the score grid, including derived handicaps.
  const sides=['home','draw','away'];
  // One margin-free vote per bookmaker. The median dampens outliers
  // and makes the prior independent of the order of the feed.
  function median(xs){
    const v=[...xs].sort((a,b)=>a-b),mid=Math.floor(v.length/2);
    return v.length%2?v[mid]:(v[mid-1]+v[mid])/2;
  }
  const books=new Set(quotes.map(o=>o.book));
  const fair=[];
  for(const book of books){
    const line=sides.map(key=>quotes.find(q=>q.book===book&&q.key===key&&q.dec>1&&Number.isFinite(q.dec)));
    if(line.some(q=>!q))continue;
    const raw=line.map(q=>1/q.dec),sum=raw.reduce((x,y)=>x+y,0);
    if(sum>=.95&&sum<=1.25)fair.push(raw.map(v=>v/sum));
  }
  const prior=calibrated?.['1x2'];
  if(prior||fair.length){
    const inverse=prior?sides.map(k=>prior[k]):sides.map((_,i)=>median(fair.map(row=>row[i])));
    const norm=inverse.reduce((s,v)=>s+v,0);
    const group=c=>c.h>c.g?0:c.h===c.g?1:2;
    const mass=[0,0,0];
    grid.forEach(c=>mass[group(c)]+=c.p);
    const weight=prior ? 1 : model.hasForm ? .45 : .7;
    for(const c of grid){
      const k=group(c);
      if(mass[k])c.p*=1-weight+weight*inverse[k]/(norm*mass[k]);
    }
  }
  // Blend complete two-sided lines after removing margin within each book.
  // This keeps an underdog's handicap tied to the actual spread.
  if(!hockey&&!e.live){
    for(const [key,opposite] of [['over','under'],['homeSpread','awaySpread']]){
      const spread=key==='homeSpread';
      const lines=new Map();
      for(const q of quotes){
        if(q.key!==key||Math.abs(q.line)%1!==.5||!(q.dec>1))continue;
        const other=quotes.find(o=>o.book===q.book&&o.key===opposite&&o.line===(spread?-q.line:q.line)&&o.dec>1);
        if(!other)continue;
        const mass=1/q.dec+1/other.dec;
        if(!(mass>=.95&&mass<=1.25))continue;
        const prices=lines.get(q.line)||new Map();
        prices.set(q.book,1/q.dec/mass);
        lines.set(q.line,prices);
      }
      const main=[...lines].sort((a,b)=>b[1].size-a[1].size||a[0]-b[0])[0];
      if(!main)continue;
      const [line,values]=main;
      const yes=c=>spread?c.h-c.g+line>0:c.h+c.g>line;
      const p=grid.reduce((s,c)=>s+(yes(c)?c.p:0),0);
      if(!(p>0&&p<1))continue;
      const market=median([...values.values()]);
      const weight=calibrated ? .25 : .65;
      const adjusted=p+weight*(market-p);
      for(const c of grid)c.p*=yes(c)?adjusted/p:(1-adjusted)/(1-p);
    }
  }
  const sum=grid.reduce((total,c)=>total+c.p,0);
  for(const c of grid)c.p/=sum;
  const chance=test=>grid.reduce((total,c)=>total+(test(c.h,c.g)?c.p:0),0);
  // Small venue samples provide context, not a substitute for the
  // model's probability. Keep the time and identity checks explicit.
  const snapshot=Date.parse(statData?.created),now=Date.now();
  const history=!hockey&&!e.live&&snapshot<=now+300000&&snapshot>now-36*3600000&&snapshot<Date.parse(e.date)
    ?statData.leagues?.[e.competitionId]?.scores:null;
  // The reliability adjustment ranks candidates only. Published probabilities
  // still come from the joint distribution, avoiding double-counting form.
  function reliability(test,p){
    if(!test||!history)return 0;
    const samples=[history[e.home.id]?.[0],history[e.away.id]?.[1]];
    if(!samples.every(rows=>rows?.length>=3))return 0;
    const [h,a]=samples.map(rows=>(rows.filter(([x,y])=>test(x,y)).length+6*p)/(rows.length+6));
    return .18*((a+h)/2-p)-.10*Math.abs(h-a);
  }
  const options=[];
  function add(family,key,line,label,test,estimate){
    const gridChance=test?chance(test):null;
    const probability=estimate??gridChance;
    if(!(probability>0&&probability<1))return;
    const price=quotes.filter(q=>q.key===key&&q.line===line&&Number.isFinite(q.dec)&&q.dec>1)
      .sort((a,b)=>b.dec-a.dec)[0];
    const dec=price?.dec??Math.round(100/probability)/100;
    if(!Number.isFinite(dec)||dec<=1)return;
    // Probability dominates. The capped price bonus avoids chasing long shots.
    const priceBonus=price ? .008+.025*Math.log(Math.min(dec,3)/1.5) : 0;
    const score=probability+reliability(test,probability)+priceBonus;
    const direction=key.endsWith('over')?1:key.endsWith('under')?-1:0;
    options.push({family,key,line,label,test,gridChance,probability,dec,estimated:!price,score,direction});
  }
  add('result','home',null,'Победа · '+e.home.name,(h,g)=>h>g);
  add('result','away',null,'Победа · '+e.away.name,(h,g)=>h<g);
  add('result','draw',null,'Ничья',(h,g)=>h===g);
  if(!hockey){
    add('result','1X',null,'Не проиграет · '+e.home.name,(h,g)=>h>=g);
    add('result','X2',null,'Не проиграет · '+e.away.name,(h,g)=>h<=g);
    add('result','12',null,'Без ничьей',(h,g)=>h!==g);
  }
  const lineText=n=>String(n).replace('.',',');
  const handled=new Set();
  for(const q of quotes){
    if(!['homeSpread','awaySpread'].includes(q.key)||Math.abs(q.line)%1!==.5)continue;
    const id=q.key+q.line;
    if(handled.has(id))continue;
    handled.add(id);
    const home=q.key==='homeSpread',side=home?e.home:e.away;
    add('result',q.key,q.line,'Фора · '+side.name+' ('+(q.line>0?'+':'')+lineText(q.line)+')',
      (h,g)=>(home?h-g:g-h)+q.line>0);
  }
  for(const [family,count,mean,stat,team] of [
    ['total',a+b,x+y,(h,g)=>h+g,null],
    ['home',a,x,h=>h,e.home],
    ['away',b,y,(_,g)=>g,e.away]
  ]){
    // Consider both sides of every nearby half-line, including the line
    // directly below the expected count even when the mean is an integer.
    const lines=new Set();
    for(let n=0;n<=Math.ceil(mean)+1;n++)lines.add(count+n+.5);
    if(!team)for(const q of quotes)if(['over','under'].includes(q.key)&&q.line>count)lines.add(q.line);
    for(const n of lines){
      const market=calibrated?.[family+'_'+n];
      const prefix=team?team.name+' · ИТ':'Тотал';
      for(const over of [true,false]){
        const key=over?'over':'under';
        add(family,team?family+'_'+key:key,n,prefix+(over?' больше ':' меньше ')+lineText(n),
          (h,g)=>over?stat(h,g)>n:stat(h,g)<n,market?.[key]);
      }
    }
  }
  if(!hockey&&(!a||!b)){
    add('btts','yes',null,'Обе забьют · да',(h,g)=>h>0&&g>0,calibrated?.btts?.yes);
    add('btts','no',null,'Обе забьют · нет',(h,g)=>!h||!g,calibrated?.btts?.no);
  }
  const statistics=statMarkets(e,statData);
  for(const {family,name,line,over,probability} of statistics){
    add(family,family+(over?'_over':'_under'),line,
      name+(over?' · больше ':' · меньше ')+lineText(line),null,probability);
  }
  // Score compatibility only exists for outcomes defined on the goal grid.
  const pairs=[];
  for(let i=0;i<options.length;i++)for(const other of options.slice(i+1)){
    const first=options[i];
    if(first.family===other.family)continue;
    let conflict=0,redundancy=0,dependence=0;
    if(first.test&&other.test){
      const joint=chance((h,g)=>first.test(h,g)&&other.test(h,g));
      if(joint<=0)continue;
      // A shared failure is costly under the one-hit-per-match rule.
      // Avoid duplicate scenarios, but also avoid a pair that cannot win together.
      dependence=joint-first.gridChance*other.gridChance;
      conflict=Math.max(0,-dependence);
      if(joint<.65*first.gridChance*other.gridChance)continue;
      redundancy=Math.max(0,joint/Math.min(first.gridChance,other.gridChance)-.85);
    }
    const items=[first,other];
    const likely=items.filter(o=>o.probability>=.50);
    const target=likely.filter(o=>o.dec>1.5);
    // Two goal totals in the same direction often describe the same
    // scenario. Prefer another comparably likely market, symmetrically.
    const repeated=first.test&&other.test&&first.direction&&first.direction===other.direction;
    const rank=10*likely.length+3*target.length+first.score+other.score+.25*Math.min(first.score,other.score)-(fit||quotes.length>=3||calibrated?.['1x2'] ? 1.1*conflict+1.05*dependence : 1.6*conflict)-.62*redundancy-(repeated ? .10 : 0);
    pairs.push({items,rank});
  }
  const best=pairs.sort((a,b)=>b.rank-a.rank)[0];
  if(!best)return [];
  const count=(n,forms)=>n+' '+forms[n%100>=11&&n%100<=14?2:n%10===1?0:n%10>=2&&n%10<=4?1:2];
  const noun=hockey?['шайба','шайбы','шайб']:['гол','гола','голов'];
  function venueContext(p){
    const counts=[history?.[e.home.id]?.[0],history?.[e.away.id]?.[1]].map(rows=>
      rows?.length>=3?rows.filter(([h,a])=>p.test(h,a)).length+' из '+rows.length:null);
    if(!counts.every(Boolean))return '';
    return 'В последних матчах «'+e.home.name+'» дома этот вариант сыграл в '+counts[0]+' случаев, а в выездных играх «'+e.away.name+'» — в '+counts[1]+'. ';
  }
  function explain(p){
    const stat=statistics.find(s=>s.family===p.family&&s.line===p.line&&s.over===(p.direction>0));
    if(stat){
      const names={yellow:['жёлтая карточка','жёлтые карточки','жёлтых карточек'],
        corners:['угловой','угловых','угловых'],sot:['удар в створ','удара в створ','ударов в створ']}[p.family];
      const target=stat.over?Math.ceil(p.line):Math.floor(p.line);
      const samples=stat.samples.map(xs=>xs?.length>=3?xs.filter(x=>(x>p.line)===stat.over).length+' из '+xs.length:null);
      const detail=samples.every(Boolean)?'Дома у «'+e.home.name+'» такой тотал прошёл в '+samples[0]+' матчей, на выезде у «'+e.away.name+'» — в '+samples[1]+'. ':
        'По соперникам мало данных, поэтому я опираюсь прежде всего на статистику турнира. ';
      const factor={yellow:'Если концовка будет напряжённой, тактические фолы могут быстро поднять тотал.',
        corners:'При затяжном давлении через фланги даже заблокированные подачи могут принести несколько угловых подряд.',
        sot:'Здесь важнее качество позиций. Дальние удары мимо ворот и блоки защитников в зачёт не идут.'};
      return 'Мой ориентир на обе команды — '+(stat.over?'минимум ':'максимум ')+count(target,names)+'. '+detail+factor[p.family];
    }
    const form=venueContext(p);
    const mean=f=>grid.reduce((sum,c)=>sum+f(c.h,c.g)*c.p,0);
    const fmt=n=>n.toFixed(1).replace('.',',');
    const h=mean(x=>x),a=mean((_,y)=>y);
    const split=(fit?'С учётом силы соперников и места игры ориентир у хозяев ':'По ожидаемой результативности у хозяев ')+fmt(h)+', у гостей '+fmt(a)+'. ';
    if(p.family==='result'){
      const context=fit?split+form:form||split;
      if(p.key==='1X'||p.key==='X2')return context+'Я бы оставил '+(p.key==='1X'?'хозяевам':'гостям')+' запас на ничью. При равном счёте им не придётся рисковать ради победного гола, чтобы прогноз прошёл.';
      if(p.key==='12')return context+'Вместо выбора стороны беру матч без ничьей. По расчёту победа одной из команд в основное время вероятнее равного счёта.';
      if(p.key==='draw')return context+'Склоняюсь к ничьей. Главный риск — поздний гол, когда на ответ почти не останется времени.';
      if(p.key.endsWith('Spread')){
        const margin=Math.ceil(Math.abs(p.line));
        return context+(p.line>0?'Фора страхует ничью'+(margin>1?' и поражение с разницей до '+(margin-1)+' включительно':'')+'.':
          'Здесь мало просто выиграть. Нужен перевес как минимум в '+count(margin,noun)+'.');
      }
      const home=p.key==='home';
      return context+((home?h-a:a-h)>.35?'В атаке я отдаю преимущество '+(home?'хозяевам':'гостям')+'. ':'Разрыв в ожидаемой результативности невелик. ')+
        'Главный риск — если соперник забьёт первым и сможет сыграть от обороны.';
    }
    if(p.family==='btts'){
      const weak=h<a?'хозяева':'гости';
      return (form||split)+(p.key==='yes'?'Жду ответа после первого гола. Отстающей команде придётся идти вперёд, а для прохода достаточно и 1:1.':
        'Вопрос в том, забьют ли '+weak+'. Им сложнее создать перевес в атаке. Даже при нескольких голах соперника сухой матч нас устроит.');
    }
    const over=p.direction>0,limit=over?Math.ceil(p.line):Math.floor(p.line);
    const total=p.family==='total',home=p.family==='home';
    const side=total?'на обе команды':home?'у хозяев':'у гостей';
    const average=total?h+a:home?h:a;
    const goal=(over?'Минимум ':'Максимум ')+count(limit,noun)+' '+side;
    const risk=over?(hockey?'Удаления могут ускорить игру и дать больше бросков с близкой дистанции.':'Ранний гол поможет этому сценарию. Отстающим придётся раскрыться.'):
      (hockey?'Главная угроза — игра без вратаря в концовке.':'Самый опасный сценарий — быстрый обмен голами, после которого игра раскроется.');
    return (limit?goal:total?'Жду нулевой ничьей':home?'Жду сухого матча гостей':'Жду сухого матча хозяев')+'. '+
      (fit?split+form:form||'Ориентир по результативности '+side+' — '+fmt(average)+'. ')+risk;
  }
  const sparse=!fit&&!(history?.[e.home.id]?.[0]?.length>=3&&history?.[e.away.id]?.[1]?.length>=3)&&!model.hasForm&&!e.rates?.length&&!quotes.length&&!calibrated;
  return best.items.sort((a,b)=>b.probability-a.probability).map(p=>({...p,reason:explain(p)+
    (sparse&&p.test?' Свежих данных о командах мало, поэтому уверенность ограничена. ':'')}));

}

export {predictions,prices,statMarkets,leagueMarkets,recordRate,recentRates};
