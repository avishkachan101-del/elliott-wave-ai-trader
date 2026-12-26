/* WavePilot Trade Decision Engine v1
   Deterministic position-management guidance; not an execution bot or profitability model. */
(() => {
  'use strict';
  const finite = v => Number.isFinite(Number(v));
  const positive = v => finite(v) && Number(v) > 0;
  const directionOf = row => row.direction === 'bullish' ? 1 : row.direction === 'bearish' ? -1 : 0;
  function atr(bars, period=14) {
    if (!Array.isArray(bars) || bars.length < period + 1) return null;
    const tr=[];
    for(let i=1;i<bars.length;i++) {
      const b=bars[i], p=bars[i-1];
      tr.push(Math.max(b.high-b.low,Math.abs(b.high-p.close),Math.abs(b.low-p.close)));
    }
    const tail=tr.slice(-period);
    return tail.reduce((s,x)=>s+x,0)/tail.length;
  }
  function validate(row,bars,currentPrice) {
    if(!row || !['bullish','bearish'].includes(row.direction)) return 'A valid LONG/SHORT direction is required.';
    for(const key of ['entry','stop','tp1','tp2','tp3']) if(!positive(row[key])) return 'Missing or invalid '+key.toUpperCase()+' level.';
    const sign=directionOf(row), e=Number(row.entry), actual=positive(row.actualEntry)?Number(row.actualEntry):e, s=Number(row.stop), t=[Number(row.tp1),Number(row.tp2),Number(row.tp3)];
    if(sign*(e-s)<=0 || t.some((x,i)=>sign*(x-e)<=0) || !(sign*(t[1]-t[0])>0 && sign*(t[2]-t[1])>0))
      return 'Trade levels are inconsistent with the selected direction.';
    if(positive(row.actualEntry) && (sign*(actual-s)<=0 || sign*(t[0]-actual)<=0))
      return 'Actual fill price is outside the original stop-to-TP1 range. Recalculate the trade levels before relying on a decision.';
    if(!Array.isArray(bars)||bars.length<2) return 'Not enough closed candles to assess the position.';
    if(!positive(currentPrice)) return 'Current market price is unavailable.';
    for(let i=0;i<bars.length;i++) {
      const b=bars[i];
      if(!b || ![b.time,b.open,b.high,b.low,b.close].every(finite) ||
        b.high<Math.max(b.open,b.close,b.low) || b.low>Math.min(b.open,b.close,b.high))
        return 'Market candle data is invalid.';
      if(i && b.time<=bars[i-1].time) return 'Market candles are not strictly chronological.';
    }
    return null;
  }
  function analyze(row,bars,currentPrice,options={}) {
    const invalid=validate(row,bars,currentPrice);
    if(invalid) return {decision:'WAIT',code:'DATA_UNAVAILABLE',title:'WAIT · DATA CHECK',reason:invalid,canConfirmFill:false};
    const sign=directionOf(row), stop=Number(row.stop), targets=[Number(row.tp1),Number(row.tp2),Number(row.tp3)];
    const start=Date.parse(row.filledAt || row.createdAt || row.signalTime || '');
    if(!Number.isFinite(start)) return {decision:'WAIT',code:'TIME_REQUIRED',title:'WAIT · ENTRY TIME REQUIRED',reason:'Confirm when this position was opened before evaluating historical price movement.',canConfirmFill:false};
    const active=bars.filter(b=>b.time>=start);
    if(!active.length) return {decision:'WAIT',code:'NO_POST_ENTRY_CANDLES',title:'WAIT · AWAITING CLOSED CANDLE',reason:'No fully closed candle is available after the recorded entry time.',canConfirmFill:false};
    const milestones={...(row.decisionMilestones||{})};
    let event=null;
    for(const candle of active) {
      const stopHit=sign>0?candle.low<=stop:candle.high>=stop;
      const hit=targets.map(level=>sign>0?candle.high>=level:candle.low<=level);
      // Conservative OHLC ambiguity policy: stop-loss takes priority within the same candle.
      if(stopHit) { event={type:'STOP',time:candle.time}; break; }
      if(hit[2]) { event={type:'TP3',time:candle.time}; break; }
      if(hit[1]&&!milestones.tp2) { event={type:'TP2',time:candle.time}; break; }
      if(hit[0]&&!milestones.tp1) { event={type:'TP1',time:candle.time}; break; }
    }
    if(event?.type==='STOP') return {decision:'CLOSE',code:'STOP_TOUCHED',title:'CLOSE · STOP LEVEL TOUCHED',reason:'A fully closed candle traded through the planned stop-loss after the recorded entry. Review the actual exchange fill and position immediately.',event,terminal:true,milestones};
    if(event?.type==='TP3') return {decision:'CLOSE',code:'TP3_REACHED',title:'CLOSE · TP3 REACHED',reason:'The final planned target was reached. Consider closing the remaining position according to your execution record.',event,terminal:true,milestones};
    if(event?.type==='TP2') return {decision:'PARTIAL CLOSE',code:'TP2_REACHED',title:'PARTIAL CLOSE · TP2 REACHED',reason:'TP2 was reached. Consider taking the planned partial profit and protecting the remaining position; do not widen the original risk.',event,milestones:{...milestones,tp1:true,tp2:true}};
    if(event?.type==='TP1') return {decision:'PARTIAL CLOSE',code:'TP1_REACHED',title:'PARTIAL CLOSE · TP1 REACHED',reason:'TP1 was reached. Consider taking the pre-planned partial profit and reassessing the remaining position.',event,milestones:{...milestones,tp1:true}};
    const volatility=atr(bars.slice(-30));
    const distance=Math.abs(Number(currentPrice)-stop);
    const nearStop=volatility>0 && distance<=volatility*.25;
    if(nearStop) return {decision:'PROTECT',code:'NEAR_STOP',title:'PROTECT · PRICE NEAR STOP',reason:'Current price is within 0.25 ATR of the planned stop. Recheck the setup and risk; never move the stop farther away to avoid a loss.',atr:volatility,milestones};
    return {decision:'HOLD',code:'SETUP_INTACT',title:'HOLD · SETUP STILL INTACT',reason:'No planned stop or target has been reached in the available closed candles. The original trade plan remains active; reassess after the next candle close.',atr:volatility,milestones};
  }
  window.WavePilotTradeDecision={analyze,atr};
  if(typeof module!=='undefined'&&module.exports) module.exports=window.WavePilotTradeDecision;
})();