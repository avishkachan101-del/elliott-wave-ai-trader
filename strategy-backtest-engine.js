/* WavePilot Elliott Wave + Harmonic walk-forward backtest.
   Each decision sees only completed candles up to that point. No exchange orders are sent. */
(() => {
  'use strict';
  function validateBars(input) {
    if(!Array.isArray(input)||input.length<221)throw new Error('At least 221 completed candles are required for the two-pattern backtest.');
    for(let i=0;i<input.length;i++){
      const b=input[i];
      if(!b||!['time','open','high','low','close','volume'].every(k=>Number.isFinite(b[k])))
        throw new Error('Invalid OHLCV candle at index '+i+'.');
      if(!(b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high)&&b.volume>=0))
        throw new Error('Invalid OHLCV candle geometry at index '+i+'.');
      if(i&&b.time<=input[i-1].time)throw new Error('Candles must be strictly chronological.');
    }
  }
  function simulate(inputBars,feePercent=0.1,options={}) {
    validateBars(inputBars);
    if(!Number.isFinite(feePercent)||feePercent<0||feePercent>1)throw new Error('Fee must be between 0 and 1 percent per side.');
    const analyzeAt=options.analyze||((bars)=>{
      if(!window.WavePilotEngine?.analyze||!window.WavePilotStrategies?.analyze)
        throw new Error('WavePilot engines are not loaded.');
      const wave=window.WavePilotEngine.analyze(bars);
      return window.WavePilotStrategies.analyze(bars,wave);
    });
    const startIndex=Number.isInteger(options.startIndex)?options.startIndex:220;
    const endIndex=Number.isInteger(options.endIndex)?options.endIndex:inputBars.length-1;
    if(startIndex<220||startIndex>=endIndex||endIndex>=inputBars.length)throw new Error('Invalid backtest evaluation range. Keep at least 220 warm-up candles before the start and include a later end candle.');
    const trades=[];let i=startIndex;
    while(i<endIndex){
      const sample=inputBars.slice(0,i+1);
      let report;
      try{report=analyzeAt(sample,i);}catch(error){if(options.onAnalysisError)options.onAnalysisError(error,i);i++;continue;}
      const selector=report?.selector,selected=selector?.selected;
      if(!['BUY','SELL'].includes(selector?.decision)||!selected){i++;continue;}
      const bullish=selected.direction==='bullish';
      if((selector.decision==='BUY')!==bullish){i++;continue;}
      const signalPrice=sample[sample.length-1].close;
      const plannedEntry=Number(selector.entry),stop=Number(selector.stop);
      const targets=[selector.target1,selector.target2,selector.target3].map(Number);
      const entryBar=inputBars[i+1],entry=entryBar.open;
      const plannedLevelsValid=Number.isFinite(plannedEntry)&&Number.isFinite(stop)&&
        targets.every(Number.isFinite)&&(bullish
          ? stop<plannedEntry&&targets[0]>plannedEntry&&targets[1]>targets[0]&&targets[2]>targets[1]
          : stop>plannedEntry&&targets[0]<plannedEntry&&targets[1]<targets[0]&&targets[2]<targets[1]);
      if(!plannedLevelsValid){i++;continue;}
      // Enter only if the next candle opens between the selector's stop and first target.
      // Gaps beyond either boundary invalidate the planned entry rather than inventing a new setup.
      const entryStillValid=bullish?entry>stop&&entry<targets[0]:entry<stop&&entry>targets[0];
      if(!entryStillValid){i++;continue;}
      const risk=Math.abs(entry-stop);
      if(!(risk>0)){i++;continue;}
      let exit=null,exitIndex=-1,result='open',tp1Touched=false,tp2Touched=false,mfe=0,mae=0;
      for(let j=i+1;j<=endIndex;j++){
        const b=inputBars[j];
        const favorable=bullish?b.high-entry:entry-b.low;
        const adverse=bullish?entry-b.low:b.high-entry;
        mfe=Math.max(mfe,favorable);mae=Math.max(mae,adverse);
        if(bullish?b.high>=targets[0]:b.low<=targets[0])tp1Touched=true;
        if(bullish?b.high>=targets[1]:b.low<=targets[1])tp2Touched=true;
        const hitStop=bullish?b.low<=stop:b.high>=stop;
        const hitTarget=bullish?b.high>=targets[2]:b.low<=targets[2];
        // Conservative ordering: if SL and TP3 occur inside the same OHLC candle, SL wins.
        if(hitStop){
          // A stop-market order cannot assume a fill at the stop after an adverse opening gap.
          // Use the candle open when it has already crossed the stop; otherwise use the stop level.
          const gapThroughStop=bullish?b.open<stop:b.open>stop;
          exit=gapThroughStop?b.open:stop;
          exitIndex=j;result='sl';break;
        }
        if(hitTarget){exit=targets[2];exitIndex=j;result='tp3';break;}
      }
      if(exit===null)break; // Exclude open positions at the sample end.
      const grossR=(bullish?exit-entry:entry-exit)/risk;
      const feeCostR=((entry+exit)*(feePercent/100))/risk;
      trades.push({
        direction:selected.direction,decision:selector.decision,strategy:selected.label,strategyId:selected.id,
        agreementFamilies:selector.agreementFamilies||[],agreement:selector.agreement||0,
        entry,plannedEntry,signalPrice,stop,target1:targets[0],target2:targets[1],target3:targets[2],
        exit,result,grossR,feeCostR,netR:grossR-feeCostR,
        tp1Touched,tp2Touched,mfeR:mfe/risk,maeR:mae/risk,
        entryTime:entryBar.time,signalTime:sample[sample.length-1].time,exitTime:inputBars[exitIndex].time
      });
      i=exitIndex+1;
    }
    let equity=0,peak=0,maxDrawdown=0;
    for(const trade of trades){equity+=trade.netR;peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,peak-equity);}
    const wins=trades.filter(t=>t.result==='tp3').length;
    const positiveNet=trades.filter(t=>t.netR>0).reduce((sum,t)=>sum+t.netR,0);
    const negativeNetAbs=Math.abs(trades.filter(t=>t.netR<0).reduce((sum,t)=>sum+t.netR,0));
    return {trades,metrics:{
      closedTrades:trades.length,wins,losses:trades.length-wins,
      winRate:trades.length?wins/trades.length*100:null,
      profitFactor:negativeNetAbs>0?positiveNet/negativeNetAbs:null,
      grossR:trades.reduce((sum,t)=>sum+t.grossR,0),
      feesR:trades.reduce((sum,t)=>sum+t.feeCostR,0),
      netR:trades.reduce((sum,t)=>sum+t.netR,0),
      averageR:trades.length?trades.reduce((sum,t)=>sum+t.netR,0)/trades.length:null,
      maxDrawdownR:maxDrawdown,tp1Touches:trades.filter(t=>t.tp1Touched).length,
      tp2Touches:trades.filter(t=>t.tp2Touched).length,
      averageMfeR:trades.length?trades.reduce((sum,t)=>sum+t.mfeR,0)/trades.length:null,
      averageMaeR:trades.length?trades.reduce((sum,t)=>sum+t.maeR,0)/trades.length:null
    },candlesUsed:inputBars.length,evaluationStartIndex:startIndex,evaluationEndIndex:endIndex,method:'Walk-forward closed-candle scan; next-candle open entry; selector-provided stop and target levels; TP3-only exit; same-candle stop priority; estimated round-trip fees; open trades excluded.'};
  }
  window.WavePilotStrategyBacktest={simulate};
  if(typeof module!=='undefined'&&module.exports)module.exports={simulate};
})();