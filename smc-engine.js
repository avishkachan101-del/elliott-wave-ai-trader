/* WavePilot AI — Smart Money Concepts research module.
   Closed-candle heuristics only; not institutional order-flow data or a probability model. */
(() => {
  'use strict';
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : 0;
  const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
  function validateBars(input){
    if(!Array.isArray(input)||input.length<220)throw new Error('At least 220 closed candles are required for SMC analysis.');
    const bars=input.map((raw,i)=>{
      if(!raw||!['time','open','high','low','close','volume'].every(k=>Number.isFinite(Number(raw[k]))))
        throw new Error('Invalid OHLCV candle at index '+i+'.');
      const b={time:Number(raw.time),open:Number(raw.open),high:Number(raw.high),low:Number(raw.low),close:Number(raw.close),volume:Number(raw.volume)};
      if(!(b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high)&&b.volume>=0))
        throw new Error('Invalid OHLCV candle at index '+i+'.');
      if(i&&b.time<=Number(input[i-1].time))throw new Error('Candles must be strictly chronological with no duplicate timestamps.');
      return b;
    });
    return bars;
  }
  function trueRanges(bars){
    return bars.map((b,i)=>i===0?b.high-b.low:Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)));
  }
  function atr(bars,n=14){
    const tr=trueRanges(bars);
    if(tr.length<n)return 0;
    let value=mean(tr.slice(1,n+1));
    for(let i=n+1;i<tr.length;i++)value=(value*(n-1)+tr[i])/n;
    return value;
  }
  function confirmedPivots(bars,depth=3){
    if(!Array.isArray(bars)||!Number.isInteger(depth)||depth<1)throw new Error('Pivot depth must be a positive integer.');
    const out=[];
    for(let i=depth;i<bars.length-depth;i++){
      let high=true,low=true;
      for(let j=i-depth;j<=i+depth;j++){
        if(j===i)continue;
        if(bars[j].high>=bars[i].high)high=false;
        if(bars[j].low<=bars[i].low)low=false;
      }
      if(high)out.push({index:i,price:bars[i].high,type:'H'});
      if(low)out.push({index:i,price:bars[i].low,type:'L'});
    }
    return out.sort((a,b)=>a.index-b.index);
  }
  function analyze(input){
    const bars=validateBars(input),last=bars.length-1,cur=bars[last],prev=bars[last-1];
    const volatility=atr(bars),pivots=confirmedPivots(bars,3);
    // Normalize consecutive same-side pivots: retain only the more extreme swing
    // until an opposite-side pivot confirms an alternating market structure.
    const swings=[];
    for(const pivot of pivots){
      const prior=swings.at(-1);
      if(prior&&prior.type===pivot.type){
        const moreExtreme=pivot.type==='H'?pivot.price>prior.price:pivot.price<prior.price;
        if(moreExtreme)swings[swings.length-1]=pivot;
      }else swings.push(pivot);
    }
    const recentSwings=swings.slice(-4);
    const highs=recentSwings.filter(p=>p.type==='H'),lows=recentSwings.filter(p=>p.type==='L');
    const h1=highs.at(-1)||null,h2=highs.at(-2)||null,l1=lows.at(-1)||null,l2=lows.at(-2)||null;
    const alternating=recentSwings.length===4&&recentSwings.every((p,i)=>i===0||p.type!==recentSwings[i-1].type);
    const structure=alternating&&h1&&h2&&l1&&l2?
      (h1.price>h2.price&&l1.price>l2.price?'BULLISH':
       h1.price<h2.price&&l1.price<l2.price?'BEARISH':'RANGE'):'UNKNOWN';
    const breakHigh=!!h1&&cur.close>h1.price&&prev.close<=h1.price;
    const breakLow=!!l1&&cur.close<l1.price&&prev.close>=l1.price;
    const bos=breakHigh&&structure==='BULLISH'?'BULLISH':breakLow&&structure==='BEARISH'?'BEARISH':null;
    const choch=breakHigh&&structure==='BEARISH'?'BULLISH':breakLow&&structure==='BULLISH'?'BEARISH':null;
    // A sweep must penetrate a confirmed swing by a meaningful ATR fraction and reclaim it with a strong close.
    const candleRange=Math.max(cur.high-cur.low,Number.EPSILON),closeLocation=(cur.close-cur.low)/candleRange;
    const sweepBuffer=volatility*.05;
    const sweepLow=!!l1&&cur.low<l1.price-sweepBuffer&&cur.close>l1.price&&closeLocation>=.6;
    const sweepHigh=!!h1&&cur.high>h1.price+sweepBuffer&&cur.close<h1.price&&closeLocation<=.4;
    // FVG: three-candle imbalance with a real middle-candle displacement; ignore tiny gaps and stale zones.
    let fvg=null;
    for(let i=last;i>=Math.max(2,last-12);i--){
      const left=bars[i-2],middle=bars[i-1],right=bars[i];
      const body=Math.abs(middle.close-middle.open);
      const bullish=middle.close>middle.open&&body>=volatility*.5&&right.low-left.high>=volatility*.1;
      const bearish=middle.close<middle.open&&body>=volatility*.5&&left.low-right.high>=volatility*.1;
      if(bullish&&right.low>left.high){
        const mitigated=bars.slice(i+1).some(b=>b.low<=right.low);
        if(!mitigated){fvg={direction:'bullish',low:left.high,high:right.low,index:i,age:last-i,displacement:body/Math.max(volatility,Number.EPSILON)};break;}
      }
      if(bearish&&right.high<left.low){
        const mitigated=bars.slice(i+1).some(b=>b.high>=right.high);
        if(!mitigated){fvg={direction:'bearish',low:right.high,high:left.low,index:i,age:last-i,displacement:body/Math.max(volatility,Number.EPSILON)};break;}
      }
    }
    // Order block: nearest opposing candle immediately preceding a confirmed structural displacement.
    let orderBlock=null;
    const displacementDirection=bos||choch;
    if(displacementDirection){
      for(let i=last;i>=Math.max(2,last-6);i--){
        const impulse=bars[i],body=Math.abs(impulse.close-impulse.open);
        const correctImpulse=displacementDirection==='BULLISH'?impulse.close>impulse.open:impulse.close<impulse.open;
        if(!correctImpulse||body<volatility*.8)continue;
        for(let j=i-1;j>=Math.max(0,i-4);j--){
          const origin=bars[j],opposing=displacementDirection==='BULLISH'?origin.close<origin.open:origin.close>origin.open;
          if(opposing){
            orderBlock={direction:displacementDirection.toLowerCase(),low:origin.low,high:origin.high,index:j,impulseIndex:i,impulseBodyAtr:body/Math.max(volatility,Number.EPSILON)};
            break;
          }
        }
        if(orderBlock)break;
      }
    }
    const rangeBars=bars.slice(-80),rangeHigh=Math.max(...rangeBars.map(b=>b.high)),rangeLow=Math.min(...rangeBars.map(b=>b.low));
    const equilibrium=(rangeHigh+rangeLow)/2,zone=cur.close>equilibrium?'PREMIUM':cur.close<equilibrium?'DISCOUNT':'EQUILIBRIUM';
    const signals=[];
    if(bos)signals.push({id:'structure-break',direction:bos.toLowerCase(),weight:3,detail:bos+' break of structure on a confirmed swing level.'});
    if(choch)signals.push({id:'change-of-character',direction:choch.toLowerCase(),weight:3,detail:choch+' change of character against the prior swing structure.'});
    if(sweepLow)signals.push({id:'sell-side-liquidity-sweep',direction:'bullish',weight:2,detail:'Meaningful sell-side liquidity sweep and strong reclaim above the confirmed swing low.'});
    if(sweepHigh)signals.push({id:'buy-side-liquidity-sweep',direction:'bearish',weight:2,detail:'Meaningful buy-side liquidity sweep and strong rejection below the confirmed swing high.'});
    if(fvg)signals.push({id:'fair-value-gap',direction:fvg.direction,weight:1,detail:fvg.direction.toUpperCase()+' unmitigated displacement FVG detected ('+fvg.age+' candles old).'});
    if(orderBlock)signals.push({id:'order-block',direction:orderBlock.direction,weight:1,detail:orderBlock.direction.toUpperCase()+' opposing candle preceding a confirmed structural displacement.'});
    const bull=signals.filter(s=>s.direction==='bullish'),bear=signals.filter(s=>s.direction==='bearish');
    const bullScore=bull.reduce((n,s)=>n+s.weight,0)+(zone==='DISCOUNT'?1:0);
    const bearScore=bear.reduce((n,s)=>n+s.weight,0)+(zone==='PREMIUM'?1:0);
    const chosen=bullScore>bearScore?{direction:'bullish',score:bullScore,items:bull}:bearScore>bullScore?{direction:'bearish',score:bearScore,items:bear}:null;
    const alignedZone=chosen&&(chosen.direction==='bullish'?zone==='DISCOUNT':zone==='PREMIUM');
    const hasTrigger=chosen&&chosen.items.some(s=>['structure-break','change-of-character','sell-side-liquidity-sweep','buy-side-liquidity-sweep'].includes(s.id));
    const candidate=chosen&&hasTrigger&&chosen.score>=3&&alignedZone?{
      direction:chosen.direction,score:clamp(chosen.score+(alignedZone?1:0),0,10),
      reasons:chosen.items.map(s=>s.detail),structure,bos,choch,zone,
      fvg:fvg&&fvg.direction===chosen.direction?fvg:null,
      orderBlock:orderBlock&&orderBlock.direction===chosen.direction?orderBlock:null,
      liquiditySweep:chosen.items.some(s=>s.id.includes('liquidity-sweep'))
    }:null;
    return {version:'1.1.0',candlesUsed:bars.length,lastCandleTime:cur.time,price:cur.close,atr:volatility,
      structure,bos,choch,zone,equilibrium,range:{high:rangeHigh,low:rangeLow},
      swingHigh:h1,swingLow:l1,fvg,orderBlock,
      liquidity:{sweptSellSide:sweepLow,sweptBuySide:sweepHigh,sweepBuffer},
      signals,candidate,score:{bullish:bullScore,bearish:bearScore}};
  }
  window.WavePilotSMC={analyze,confirmedPivots,atr};
})();
