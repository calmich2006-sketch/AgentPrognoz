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
    const season=recordRate(t.record,e.kind==='football');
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
      /^W|^D|^L/.test(g.gameResult)&&[g.homeTeamScore,g.awayTeamScore].every(v=>/^\d+$/.test(String(v))));
    if(games.length<3)return null;
    const points=games.slice(0,5).map(g=>{
      const home=String(g.homeTeamId)===String(t.id);
      return [Number(home?g.homeTeamScore:g.awayTeamScore),Number(home?g.awayTeamScore:g.homeTeamScore)];
    });
    rates.push([0,1].map(i=>points.reduce((s,p)=>s+Math.min(p[i],e.kind==='hockey'?8:5),0)/points.length));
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
        out.push({family,name,line,over:over>.5,probability,baseline:1/(1+Math.exp(-(over>.5?base:-base)))});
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
function predictions(e,leagueData,statData){
  const hockey=e.kind==='hockey',a=e.live?Number(e.home.score)||0:0,b=e.live?Number(e.away.score)||0:0;
  const clock=String(e.displayClock||e.detail).match(/(\d+)(?::(\d+))?/);
  const elapsed=hockey&&clock&&e.period?e.period*20-Number(clock[1])-Number(clock[2]||0)/60:
    /half.?time|^HT$/i.test(e.detail)?45:Number(clock?.[1]||0);
  const left=e.live?Math.max(.01,Math.min(1,1-elapsed/(hockey?60:90))):1;
  const model=buildForecast(e);
  const [x,y]=model.lambda.map((v,i)=>(e.rates?.length===2 ? .7*v+.3*e.rates[i]:v)*left);
  const grid=[];
  for(let i=0;i<18;i++)for(let j=0;j<18;j++)grid.push({h:a+i,g:b+j,p:poisson(x,i)*poisson(y,j)});
  const quotes=e.prices||[];
  const calibrated=leagueMarkets(e,leagueData);
  // Apply the three-way prior to the score grid, including derived handicaps.
  const sides=['home','draw','away'];
  const complete=quotes.map(o=>sides.map(key=>quotes.find(q=>q.book===o.book&&q.key===key)))
    .find(set=>set.every(q=>q&&Number.isFinite(q.dec)&&q.dec>1));
  const prior=calibrated?.['1x2'];
  if(prior||complete){
    const inverse=prior?sides.map(k=>prior[k]):complete.map(q=>1/q.dec);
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
        const prices=lines.get(q.line)||[];
        prices.push(1/q.dec/mass);
        lines.set(q.line,prices);
      }
      const main=[...lines].sort((a,b)=>b[1].length-a[1].length)[0];
      if(!main)continue;
      const [line,values]=main;
      const yes=c=>spread?c.h-c.g+line>0:c.h+c.g>line;
      const p=grid.reduce((s,c)=>s+(yes(c)?c.p:0),0);
      if(!(p>0&&p<1))continue;
      const market=values.reduce((s,v)=>s+v,0)/values.length;
      const weight=calibrated ? .25 : .65;
      const adjusted=p+weight*(market-p);
      for(const c of grid)c.p*=yes(c)?adjusted/p:(1-adjusted)/(1-p);
    }
  }
  const sum=grid.reduce((total,c)=>total+c.p,0);
  for(const c of grid)c.p/=sum;
  const chance=test=>grid.reduce((total,c)=>total+(test(c.h,c.g)?c.p:0),0);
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
    const score=probability+(price ? .01+.05*Math.log(Math.min(dec,3)/1.5) : 0);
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
    let conflict=0;
    if(first.test&&other.test){
      const joint=chance((h,g)=>first.test(h,g)&&other.test(h,g));
      if(joint<=0)continue;
      conflict=Math.max(0,first.gridChance*other.gridChance-joint);
    }
    const items=[first,other];
    const likely=items.filter(o=>o.probability>=.50);
    const target=likely.filter(o=>o.dec>1.5);
    // Two goal totals in the same direction often describe the same
    // scenario. Prefer another comparably likely market, symmetrically.
    const repeated=first.test&&other.test&&first.direction&&first.direction===other.direction;
    const rank=10*likely.length+3*target.length+first.score+other.score-1.6*conflict-(repeated ? .09 : 0);
    pairs.push({items,rank});
  }
  const best=pairs.sort((a,b)=>b.rank-a.rank)[0];
  if(!best)return [];
  const goals=side=>grid.reduce((sum,c)=>sum+c[side]*c.p,0);
  const decimal=n=>n.toFixed(2).replace('.',',');
  const percent=p=>Math.round(p*100)+'%';
  function explain(p){
    const stat=statistics.find(s=>s.family===p.family&&s.line===p.line);
    if(stat){
      const limit=stat.over?'как минимум '+Math.ceil(stat.line):'не более '+Math.floor(stat.line);
      const event={yellow:'Жёлтые карточки',corners:'Угловые',sot:'Удары в створ'}[p.family];
      return event+' за матч — '+limit+'. Базовая оценка в лиге — '+percent(stat.baseline)+', с учётом домашних и выездных матчей этих команд — '+percent(p.probability)+'.';
    }
    const chanceText=' Вероятность по модели — '+percent(p.probability)+'.';
    if(p.family==='result'){
      const h=chance((i,j)=>i>j),a=chance((i,j)=>j>i);
      if(p.key==='1X'||p.key==='X2')return 'Победа команды — '+percent(p.key==='1X'?h:a)+', ничья — '+percent(1-h-a)+'. Оба исхода подходят для этого варианта.';
      return 'По расчёту хозяева забьют в среднем '+decimal(goals('h'))+', гости — '+decimal(goals('g'))+'.'+chanceText;
    }
    if(p.family==='btts')return 'Шанс забить хотя бы раз у хозяев — '+percent(chance(h=>h>0))+', у гостей — '+percent(chance((h,g)=>g>0))+'.'+chanceText;
    const mean=p.family==='total'?goals('h')+goals('g'):goals(p.family==='home'?'h':'g');
    const who=p.family==='total'?'на матч':p.family==='home'?'для хозяев':'для гостей';
    return 'Средний тотал '+who+' по модели — '+decimal(mean)+'. Для прохода нужно '+(p.direction>0?'не меньше '+Math.ceil(p.line):'не больше '+Math.floor(p.line))+'.'+chanceText;
  }
  return best.items.sort((a,b)=>b.probability-a.probability).map(p=>({...p,reason:explain(p)}));
}

export {predictions,prices,statMarkets,leagueMarkets,recordRate,recentRates};
