/* WavePilot AI — Smart Money Concepts research module.
   Deterministic closed-candle heuristics; not institutional order-flow data or a probability model. */
(() => {
  'use strict';
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : 0;
  const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
  function atr(bars,n=14){
    const tr=bars.map((b,i)=>i?Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)):b.high-b.low);
    return mean(tr.slice(-n));
  }
  function confirmedPivots(bars,depth=3){
    const out=[];
    for(let i=depth;i<bars.length-depth;i++){
      let high=true,low=true;
      for(let j=i-depth;j<=i+depth;j++){if(j===i)continue;if(bars[j].high>=bars[i].high)high=false;if(bars[j].low<=bars[i].low)low=false;}
      if(high)out.push({index:i,price:bars[i].high,type:'H'});
      if(low)out.push({index:i,price:bars[i].low,type:'L'});
    }
    return out.sort((a,b)=>a.index-b.index);
  }
  function analyze(input){
    if(!Array.isArray(input)||input.length<220)throw new Error('At least 220 closed candles are required for SMC analysis.');
    const bars=input.filter(b=>[b.time,b.open,b.high,b.low,b.close,b.volume].every(v=>Number.isFinite(Number(v)))).map(b=>({time:Number(b.time),open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close),volume:Number(b.volume)}));
    if(bars.length<220)throw new Error('Not enough valid closed candles for SMC analysis.');
    const last=bars.length-1,cur=bars[last],prev=bars[last-1],volatility=atr(bars),pivots=confirmedPivots(bars,3);
    const highs=pivots.filter(p=>p.type==='H'),lows=pivots.filter(p=>p.type==='L');
    const h1=highs.at(-1),h2=highs.at(-2),l1=lows.at(-1),l2=lows.at(-2);
    const structure=h1&&h2&&l1&&l2?(h1.price>h2.price&&l1.price>l2.price?'BULLISH':h1.price<h2.price&&l1.price<l2.price?'BEARISH':'RANGE'):'UNKNOWN';
    const breakHigh=!!h1&&cur.close>h1.price&&prev.close<=h1.price;
    const breakLow=!!l1&&cur.close<l1.price&&prev.close>=l1.price;
    const bos=breakHigh&&structure==='BULLISH'?'BULLISH':breakLow&&structure==='BEARISH'?'BEARISH':null;
    const choch=breakHigh&&structure==='BEARISH'?'BULLISH':breakLow&&structure==='BULLISH'?'BEARISH':null;
    const sweepLow=!!l1&&cur.low<l1.price&&cur.close>l1.price&&cur.close>cur.open;
    const sweepHigh=!!h1&&cur.high>h1.price&&cur.close<h1.price&&cur.close<cur.open;
    let fvg=null;
    for(let i=last;i>=Math.max(2,last-20);i--){
      const left=bars[i-2],right=bars[i];
      if(right.low>left.high&&right.low-left.high>=volatility*.08){fvg={direction:'bullish',low:left.high,high:right.low,index:i};break;}
      if(right.high<left.low&&left.low-right.high>=volatility*.08){fvg={direction:'bearish',low:right.high,high:left.low,index:i};break;}
    }
    let orderBlock=null;
    const displacementDirection=bos||choch;
    if(displacementDirection){
      for(let i=last-1;i>=Math.max(0,last-8);i--){
        const b=bars[i],body=Math.abs(b.close-b.open);
        if(body>=volatility*.25&&((displacementDirection==='BULLISH'&&b.close<b.open)||(displacementDirection==='BEARISH'&&b.close>b.open))){
          orderBlock={direction:displacementDirection==='BULLISH'?'bullish':'bearish',low:b.low,high:b.high,index:i};break;
        }
      }
    }
    const rangeHigh=Math.max(...bars.slice(-80).map(b=>b.high)),rangeLow=Math.min(...bars.slice(-80).map(b=>b.low));
    const equilibrium=(rangeHigh+rangeLow)/2;
    const zone=cur.close>equilibrium?'PREMIUM':cur.close<equilibrium?'DISCOUNT':'EQUILIBRIUM';
    const signals=[];
    if(bos)signals.push({id:'structure-break',direction:bos.toLowerCase(),weight:3,detail:bos+' break of structure on a confirmed swing level.'});
    if(choch)signals.push({id:'change-of-character',direction:choch.toLowerCase(),weight:3,detail:choch+' change of character against the prior swing structure.'});
    if(sweepLow)signals.push({id:'sell-side-liquidity-sweep',direction:'bullish',weight:2,detail:'Sell-side liquidity swept and reclaimed above the confirmed swing low.'});
    if(sweepHigh)signals.push({id:'buy-side-liquidity-sweep',direction:'bearish',weight:2,detail:'Buy-side liquidity swept and rejected below the confirmed swing high.'});
    if(fvg)signals.push({id:'fair-value-gap',direction:fvg.direction,weight:1,detail:fvg.direction.toUpperCase()+' fair value gap detected in the recent closed candles.'});
    if(orderBlock)signals.push({id:'order-block',direction:orderBlock.direction,weight:1,detail:orderBlock.direction.toUpperCase()+' opposing candle before a qualifying displacement.'});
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
    return {version:'1.0.0',candlesUsed:bars.length,lastCandleTime:cur.time,price:cur.close,atr:volatility,
      structure,bos,choch,zone,equilibrium,range:{high:rangeHigh,low:rangeLow},
      swingHigh:h1||null,swingLow:l1||null,fvg,orderBlock,liquidity:{sweptSellSide:sweepLow,sweptBuySide:sweepHigh},
      signals,candidate,score:{bullish:bullScore,bearish:bearScore}};
  }
  window.WavePilotSMC={analyze,confirmedPivots};
})();
