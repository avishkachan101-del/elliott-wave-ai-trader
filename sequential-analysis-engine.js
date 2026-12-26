/* WavePilot AI — sequential market-analysis pipeline.
   Deterministic OHLCV rules; not machine learning or a profitability guarantee. */
(() => {
  'use strict';
  const validBars = bars => Array.isArray(bars) && bars.length >= 40 && bars.every((b,i) =>
    b && [b.open,b.high,b.low,b.close,b.time].every(Number.isFinite) &&
    b.high >= Math.max(b.open,b.close,b.low) && b.low <= Math.min(b.open,b.close,b.high) &&
    (!i || b.time > bars[i-1].time));
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
  function atr(bars,n=14){
    if(!validBars(bars)||bars.length<n+1)return null;
    const tr=[];
    for(let i=1;i<bars.length;i++)tr.push(Math.max(bars[i].high-bars[i].low,Math.abs(bars[i].high-bars[i-1].close),Math.abs(bars[i].low-bars[i-1].close)));
    return mean(tr.slice(-n));
  }
  const side = d => d==='BULLISH'||d==='bullish'?'bullish':d==='BEARISH'||d==='bearish'?'bearish':null;
  const price = v => Number.isFinite(Number(v)) && Number(v)>0 ? Number(v) : null;
  function analyze({bars,higherBars,symbol='BTCUSDT',timeframe='15m',market='spot'}={}){
    if(!validBars(bars))throw new Error('Sequential analysis needs at least 40 valid, chronological closed candles.');
    const last=bars[bars.length-1],current=last.close,vol=atr(bars);
    if(!(vol>0))throw new Error('ATR is unavailable; no safe limit-order distance can be calculated.');
    const smc=window.WavePilotSMC?.analyze?.(bars)||null;
    const htf=validBars(higherBars)?window.WavePilotSMC?.analyze?.(higherBars)||null:null;
    const structure=smc?.structure||'UNKNOWN';
    const directionStructure=side(structure);
    const htfDirection=side(htf?.structure);
    const htfConflict=!!(htfDirection&&directionStructure&&htfDirection!==directionStructure);
    // Never create an order when the local and higher-timeframe structures disagree.
    const direction=htfConflict?null:(htfDirection||directionStructure);
    const srHigh=price(smc?.swingHigh?.price),srLow=price(smc?.swingLow?.price);
    const support=srLow, resistance=srHigh;
    const equalHighs=bars.slice(-80).filter(b=>Math.abs(b.high-(resistance||b.high))<=vol*.12).length>=2;
    const equalLows=bars.slice(-80).filter(b=>Math.abs(b.low-(support||b.low))<=vol*.12).length>=2;
    const liquidity=smc?.liquidity||{};
    const bos=side(smc?.bos),choch=side(smc?.choch);
    const trigger=direction && (bos===direction || choch===direction || (direction==='bullish'&&liquidity.sweptSellSide) || (direction==='bearish'&&liquidity.sweptBuySide));
    let zone=null,zoneSource='ATR pullback fallback';
    if(direction){
      const ob=smc?.orderBlock, fvg=smc?.fvg;
      if(ob&&side(ob.direction)===direction&&price(ob.low)&&price(ob.high)&&ob.high>=ob.low){zone={low:ob.low,high:ob.high};zoneSource='Order Block';}
      else if(fvg&&side(fvg.direction)===direction&&price(fvg.low)&&price(fvg.high)&&fvg.high>=fvg.low){zone={low:fvg.low,high:fvg.high};zoneSource='Fair Value Gap';}
      else if(direction==='bullish'&&support&&support<current){zone={low:support-vol*.12,high:support+vol*.12};zoneSource='Support retest';}
      else if(direction==='bearish'&&resistance&&resistance>current){zone={low:resistance-vol*.12,high:resistance+vol*.12};zoneSource='Resistance retest';}
      else if(direction==='bullish'){zone={low:current-vol*.75,high:current-vol*.35};}
      else {zone={low:current+vol*.35,high:current+vol*.75};}
    }
    let entry=null,stop=null,tp1=null,tp2=null,tp3=null,rr=null;
    if(direction&&zone){
      const sign=direction==='bullish'?1:-1;
      entry=(zone.low+zone.high)/2;
      // A limit order must be passive relative to the latest closed price.
      if(direction==='bullish'&&entry>=current)entry=current-vol*.5;
      if(direction==='bearish'&&entry<=current)entry=current+vol*.5;
      stop=direction==='bullish'?Math.min(zone.low,support??zone.low)-vol*.25:Math.max(zone.high,resistance??zone.high)+vol*.25;
      const risk=Math.abs(entry-stop);
      if(risk>0){tp1=entry+sign*risk;tp2=entry+sign*risk*2;tp3=entry+sign*risk*3;rr=3;}
      else {entry=stop=tp1=tp2=tp3=null;}
    }
    const stages=[
      {number:1,name:'Market Structure',strategy:'Dow Theory · Confirmed Swing High / Low',status:directionStructure?'PASS':'REVIEW',result:structure,detail:'HH/HL and LH/LL structure is derived from confirmed swing pivots.'},
      {number:2,name:'Higher Timeframe Direction',strategy:'Multi-Timeframe Structure',status:htfDirection?(htfDirection===direction?'PASS':'CONFLICT'):'REVIEW',result:htf?.structure||'Unavailable',detail:htfDirection?'Higher-timeframe structure checked independently.':'Higher-timeframe structure could not establish a directional bias.'},
      {number:3,name:'Support & Resistance',strategy:'Swing Levels · Supply / Demand references',status:support||resistance?'PASS':'REVIEW',result:'Support '+(support??'—')+' · Resistance '+(resistance??'—'),detail:'Nearest confirmed swing levels are used as key price references; these are not guaranteed institutional zones.'},
      {number:4,name:'Liquidity',strategy:'Equal Highs / Lows · Buy-side / Sell-side Sweep',status:(equalHighs||equalLows||liquidity.sweptBuySide||liquidity.sweptSellSide)?'PASS':'MONITOR',result:[equalHighs?'Equal highs':null,equalLows?'Equal lows':null,liquidity.sweptBuySide?'Buy-side swept':null,liquidity.sweptSellSide?'Sell-side swept':null].filter(Boolean).join(' · ')||'No confirmed sweep',detail:'Liquidity observations are derived from recent swing levels and closed-candle sweeps.'},
      {number:5,name:'BOS / CHoCH Confirmation',strategy:'Structure Break · Change of Character',status:trigger?'PASS':'WAIT FOR CONFIRMATION',result:'BOS '+(smc?.bos||'—')+' · CHoCH '+(smc?.choch||'—'),detail:'A directional structural break, character change, or matching liquidity sweep is required to mark this stage confirmed.'},
      {number:6,name:'Entry Zone',strategy:'Order Block · FVG · Retest · ATR fallback',status:zone?'LIMIT ZONE READY':'BLOCKED',result:zone?zoneSource+' · '+zone.low+' – '+zone.high:'No directional zone',detail:zone?'The limit price is placed inside a directional pullback zone; it is not an instruction to execute automatically.':'A directional bias is not available.'},
      {number:7,name:'Stop Loss & Take Profit',strategy:'Structural Invalidation · 1R / 2R / 3R',status:entry&&stop&&tp3?'CALCULATED':'BLOCKED',result:entry?'SL '+stop+' · TP '+tp1+' / '+tp2+' / '+tp3:'Risk levels unavailable',detail:'Targets are R-multiples from the structural stop; fees, spread, funding and slippage are not included.'},
      {number:8,name:'Final AI Decision',strategy:'Sequential validation · Pending Limit Order',status:entry?'LIMIT ORDER':'NO SAFE ORDER',result:entry?(direction==='bullish'?'BUY LIMIT':'SELL LIMIT'):'No directional limit order',detail:entry?(trigger?'Structure and trigger support a pending limit setup.':'Provisional limit scenario only; wait for stage 5 confirmation before treating it as actionable.'):'No safe directional limit price can be calculated from the current structure.'}
    ];
    const usable=!!(direction&&entry&&stop&&tp1&&tp2&&tp3);
    return {version:'1.0.1',symbol,timeframe,market,currentPrice:current,lastCandleTime:last.time,atr:vol,direction,structure,htfDirection,htfConflict,smc,htf,stages,
      plan:usable?{valid:true,direction,entry,limitEntry:entry,stop,limitStop:stop,tp1,limitTp1:tp1,tp2,limitTp2:tp2,tp3,limitTp3:tp3,zone,zoneSource,triggerConfirmed:!!trigger,provisional:!trigger,rr,currentPrice:current}:null,
      decision:usable?(direction==='bullish'?'BUY LIMIT':'SELL LIMIT'):'NO SAFE LIMIT ORDER',
      reason:usable?(trigger?'Sequential structure checks produced a pending limit-order setup.':'A provisional limit zone is available, but BOS/CHoCH confirmation is still missing.'):htfConflict?'Higher-timeframe and current-timeframe structures conflict. No limit order is allowed until they align.':'No confirmed directional structure; the engine will not invent an order direction.'};
  }
  window.WavePilotSequential={analyze};
})();