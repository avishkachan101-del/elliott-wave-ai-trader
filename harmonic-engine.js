/* WavePilot AI — Harmonic Pattern Engine v1
 * Confirmed five-pivot XABCD research patterns.
 * Ratios follow published Harmonic Trading pattern definitions; no performance edge is implied.
 */
(() => {
  'use strict';
  const DEPTHS=[2,3,5,8];
  const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
  const PATTERNS=[
    {name:'Gartley',b:[.588,.648],d:[.756,.816],bc:[1.13,1.618],c:[.382,.886],dMode:'retracement'},
    {name:'Bat',b:[.382,.50],d:[.856,.916],bc:[1.618,2.618],c:[.382,.886],dMode:'retracement'},
    {name:'Butterfly',b:[.756,.816],d:[1.27,1.618],bc:[1.618,2.24],c:[.382,.886],dMode:'extension'},
    {name:'Crab',b:[.382,.618],d:[1.58,1.66],bc:[2.24,3.618],c:[.382,.886],dMode:'extension'},
    {name:'Deep Crab',b:[.856,.916],d:[1.58,1.66],bc:[2.24,3.618],c:[.382,.886],dMode:'extension'}
  ];
  function pivots(bars,depth){
    const out=[];
    for(let i=depth;i<bars.length-depth;i++){
      let high=true,low=true;
      for(let j=i-depth;j<=i+depth;j++){if(j===i)continue;if(bars[j].high>=bars[i].high)high=false;if(bars[j].low<=bars[i].low)low=false;}
      if(high)out.push({index:i,price:bars[i].high,type:'H',depth});
      if(low)out.push({index:i,price:bars[i].low,type:'L',depth});
    }
    return out.sort((a,b)=>a.index-b.index);
  }
  function normalizePivots(raw){
    const out=[];
    for(const p of raw){
      const prior=out.at(-1);
      if(prior&&prior.type===p.type){
        if(p.type==='H'?p.price>prior.price:p.price<prior.price)out[out.length-1]=p;
      }else if(!prior||prior.index!==p.index)out.push(p);
    }
    return out;
  }
  function evaluatePattern(points,direction,context={}){
    if(!Array.isArray(points)||points.length!==5)return null;
    const expected=direction==='bullish'?['L','H','L','H','L']:direction==='bearish'?['H','L','H','L','H']:null;
    if(!expected||points.some((p,i)=>p.type!==expected[i]||!Number.isFinite(p.price)||!Number.isInteger(p.index)))return null;
    const [x,a,b,c,d]=points.map(p=>p.price);
    const xa=Math.abs(a-x),ab=Math.abs(b-a),bc=Math.abs(c-b),cd=Math.abs(d-c);
    if([xa,ab,bc,cd].some(v=>!(v>0)))return null;
    const bRatio=ab/xa,cRatio=bc/ab,dRatio=Math.abs(a-d)/xa,bcProjection=cd/bc;
    const current=context.current,previous=context.previous,atr=Number(context.atr);
    if(!current||!previous||!Number.isFinite(atr)||atr<=0||!Number.isInteger(context.currentIndex))return null;
    if(context.currentIndex<=points[4].index)return null;
    const bullish=direction==='bullish';
    const reversalConfirmed=bullish?
      current.close>current.open&&current.close>(previous.high+previous.low)/2&&current.close>d:
      current.close<current.open&&current.close<(previous.high+previous.low)/2&&current.close<d;
    if(!reversalConfirmed)return null;
    const pattern=PATTERNS.find(p=>bRatio>=p.b[0]&&bRatio<=p.b[1]&&cRatio>=p.c[0]&&cRatio<=p.c[1]&&
      dRatio>=p.d[0]&&dRatio<=p.d[1]&&bcProjection>=p.bc[0]&&bcProjection<=p.bc[1]&&
      (p.dMode==='retracement'?(bullish?d>x:d<x):(bullish?d<x:d>x)));
    if(!pattern)return null;
    const sign=bullish?1:-1,entry=current.close,stop=d-sign*atr*.5,risk=Math.abs(entry-stop);
    const targets=[c,a,a+sign*xa*.618];
    if(!(risk>0)||targets.some(t=>bullish?t<=entry:t>=entry))return null;
    const rr=targets.map(t=>Math.abs(t-entry)/risk);
    const ratioError=(Math.abs(bRatio-(pattern.b[0]+pattern.b[1])/2)/(pattern.b[1]-pattern.b[0])+
      Math.abs(dRatio-(pattern.d[0]+pattern.d[1])/2)/(pattern.d[1]-pattern.d[0])+
      Math.abs(bcProjection-(pattern.bc[0]+pattern.bc[1])/2)/(pattern.bc[1]-pattern.bc[0]))/3;
    const score=Math.max(0,Math.min(100,Math.round(90-ratioError*25)));
    return {pattern:pattern.name,direction,entryType:'market',points,ratios:{bOfXA:bRatio,cOfAB:cRatio,dOfXA:dRatio,cdOfBC:bcProjection},
      potentialReversalZone:{price:d,atrBuffer:atr*.5},confirmation:{type:'closed-candle-reversal',candleIndex:context.currentIndex},
      entry,stop,targets:{target1:targets[0],target2:targets[1],target3:targets[2]},riskReward:rr,score,
      note:'Confirmed XABCD ratio match plus closed-candle reversal. Pattern score is a rule-fit ranking, not a probability.'};
  }
  function analyze(input){
    if(!Array.isArray(input)||input.length<100)throw new Error('At least 100 closed candles are required for harmonic analysis.');
    const bars=input.map((b,i)=>{
      if(!b||!['time','open','high','low','close'].every(k=>Number.isFinite(Number(b[k])))||
        !(b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high))||
        (i&&b.time<=input[i-1].time))throw new Error('Invalid or non-chronological OHLC candle at index '+i+'.');
      return {time:Number(b.time),open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close)};
    });
    const tr=bars.map((b,i)=>i?Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)):b.high-b.low);
    const atr=mean(tr.slice(-14)),last=bars.length-1,previous=bars[last-1],current=bars[last],all=[];
    for(const depth of DEPTHS){
      const swings=normalizePivots(pivots(bars,depth));
      if(swings.length<5)continue;
      const points=swings.slice(-5);
      for(const direction of ['bullish','bearish']){
        const result=evaluatePattern(points,direction,{current,previous,atr,currentIndex:last});
        if(result)all.push({...result,pivotDepth:depth,pivotAge:last-points[4].index});
      }
    }
    const unique=new Map();
    for(const p of all){const key=p.direction+':'+p.pattern+':'+p.points.map(x=>x.index).join('-');const old=unique.get(key);if(!old||p.score>old.score)unique.set(key,p);}
    const candidates=[...unique.values()].sort((a,b)=>b.score-a.score||a.pivotAge-b.pivotAge);
    return {version:'1.0.0',candlesUsed:bars.length,lastCandleTime:bars[last].time,price:current.close,
      candidates, best:candidates[0]||null, status:candidates.length?'CONFIRMED REVERSAL':'NO CONFIRMED HARMONIC SETUP'};
  }
  window.WavePilotHarmonic={analyze,evaluatePattern,pivots};
  if(typeof module!=='undefined'&&module.exports)module.exports={analyze,evaluatePattern,pivots};
})();
