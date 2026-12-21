// Estimate map strength from the margin-free series price and a shrunk
// win/loss record. Enumerate only legal paths (stop on a deciding win).
function paths(target,p,a=0,b=0,w=1,out=[]){
  if(a===target||b===target)out.push({a,b,w});
  else{
    paths(target,p,a+1,b,w*p,out);
    paths(target,p,a,b+1,w*(1-p),out);
  }
  return out;
}
function strength(team){
  const [w,l]=team.record||[0,0];
  return {wins:w,n:w+l,rating:Math.log((w+8)/(l+8))};
}
export function seriesReport(e,now){
  if(!e||!['cs2','dota2'].includes(e.discipline)||!['BO3','BO5'].includes(e.detail)||
     !e.home.id||!e.away.id||e.home.id===e.away.id||e.live||e.completed||e.state!=='pre')return null;
  const kick=Date.parse(e.date);
  if(!Number.isFinite(kick)||kick<=now||kick>now+8*86400000)return null;
  const target=e.detail==='BO3'?2:3;
  const h=strength(e.home),a=strength(e.away);
  const quotes=(e.prices||[]).filter(pair=>pair.length===2&&pair.every(x=>Number.isFinite(x)&&x>1));
  const form=e.mapForm?.length===2&&e.mapForm.every(g=>g.n>=3&&g.n<=10&&
    [g.won,g.lost].every(v=>Number.isSafeInteger(v)&&v>=0)&&g.won+g.lost>=g.n)?e.mapForm:null;
  if(!quotes.length&&Math.min(h.n,a.n)<3&&!form)return null;
  const fair=quotes.map(([x,y])=>y/(x+y)).sort((a,b)=>a-b);
  const mid=Math.floor(fair.length/2);
  const market=!fair.length ? .5:fair.length%2?fair[mid]:(fair[mid-1]+fair[mid])/2;
  const prior=1/(1+Math.exp(.75*(a.rating-h.rating)));
  const depth=Math.min(h.n,a.n);
  const weight=quotes.length?(depth<3?1:Math.max(.75,.94-Math.min(depth,25)*.008)):0;
  let win=weight*market+(1-weight)*prior;
  // Shrink short streaks toward an even map. Convert map strength to
  // a series chance before mixing it with the margin-free match price.
  if(form){
    const rating=g=>Math.log((g.won+8)/(g.lost+8));
    const perMap=1/(1+Math.exp((rating(form[1])-rating(form[0]))/2));
    const chance=paths(target,perMap).reduce((s,c)=>s+(c.a>c.b?c.w:0),0);
    const blend=quotes.length ? .10:depth>=3 ? .35:1;
    win+=(chance-win)*blend;
  }
  let lo=0,hi=1;
  for(let i=0;i<24;i++){
    const p=(lo+hi)/2;
    const pr=paths(target,p).reduce((s,c)=>s+(c.a>c.b?c.w:0),0);
    if(pr<win)lo=p;else hi=p;
  }
  const scores=paths(target,(lo+hi)/2);
  const home=win>=.5,side=home?'home':'away',index=home?0:1;
  const team='{'+side+'}',other=home?'{away}':'{home}';
  const strong=home?h:a,weak=home?a:h;
  const evidence=form?
    'За последние '+form[0].n+' серий у «{home}» счёт по картам '+form[0].won+'–'+form[0].lost+
    ', у «{away}» за '+form[1].n+' серий — '+form[1].won+'–'+form[1].lost+'. ':
    Math.min(h.n,a.n)>=3?
    'У «'+team+'» '+strong.wins+' побед из '+strong.n+' матчей в статистике турниров, у «'+other+'» — '+weak.wins+' из '+weak.n+'. ':
    'У одной из команд мало сыгранных серий. В первую очередь опираюсь на предматчевую линию. ';
  const chance=home?win:1-win,price=Math.max(...quotes.map(p=>p[index]),0);
  const first={family:'result',key:side,line:null,direction:0,probability:chance,
    estimated:!price,dec:price||Math.round(100/chance)/100,label:'Победа в серии · '+team,
    reason:evidence+(Math.abs(win-.5)<.055?'Пара близкая по силе. Небольшой перевес у «'+team+'», поэтому здесь особенно важна первая карта.':
      'Выбираю «'+team+'» на всю серию. В формате '+e.detail+' можно уступить первую карту и всё равно выиграть матч.')};
  const options=[];
  for(let line=target+.5;line<2*target-1;line++){
    const over=scores.reduce((s,c)=>s+(c.a+c.b>line?c.w:0),0);
    const direction=over>=.5?1:-1,probability=Math.max(over,1-over);
    const n=direction>0?Math.ceil(line):Math.floor(line);
    const note=direction>0?
      'Жду, что «'+other+'» навяжет борьбу. Для прохода нужно минимум '+n+' '+(n===5?'карт':'карты')+'. Обмен победами на старте приблизит такой сценарий.':
      'Жду, что «'+team+'» не затянет серию. '+(n===target?'Нужна сухая победа одной из команд.':'Достаточно завершить матч до решающей карты.');
    options.push({family:'total',key:direction>0?'over':'under',direction,line,probability,dec:Math.round(100/probability)/100,
      estimated:true,label:'Карты · '+(direction>0?'больше ':'меньше ')+String(line).replace('.',','),
      reason:note+' В формате '+e.detail+' игра заканчивается, как только одна из команд возьмёт '+target+' карты.'});
  }
  const second=options.sort((x,y)=>Number(y.dec>1.5)-Number(x.dec>1.5)||y.probability-x.probability)[0];
  return {picks:[first,second],kick,home:e.home.id,away:e.away.id,format:e.detail,discipline:e.discipline,evidence:true,inputs:1+Number(!!form)+Number(!!quotes.length),live:false};
}
export function seriesVerdict(report,e){
  if(!e?.completed||report.kick!==Date.parse(e.date)||report.home!==e.home.id||report.away!==e.away.id||
     report.format!==e.detail||report.discipline!==e.discipline||report.picks?.length!==2)return null;
  if(![e.home.score,e.away.score].every(n=>/^[0-3]$/.test(n)))return null;
  const x=+e.home.score,y=+e.away.score;
  if(x===y||Math.max(x,y)!==(report.format==='BO3'?2:3))return null;
  const hits=report.picks.map(p=>p.family==='result'?(p.key==='home'?x>y:y>x):p.direction*(x+y-p.line)>0);
  return hits.some(Boolean)?1:0;
}
