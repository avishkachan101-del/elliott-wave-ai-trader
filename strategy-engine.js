/* WavePilot AI — focused Elliott Wave + Harmonic selector.
   Only confirmed closed-candle Elliott and XABCD harmonic setups are eligible.
   These are experimental rule-based analyses, not validated profitability claims. */
(() => {
  'use strict';
  const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
  function atrSeries(bars,n=14){
    const tr=bars.map((b,i)=>i===0?b.high-b.low:Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)));
    if(tr.length<=n)return null;
    let value=mean(tr.slice(1,n+1));
    for(let i=n+1;i<tr.length;i++)value=(value*(n-1)+tr[i])/n;
    return value;
  }
  function analyze(inputBars,waveAnalysis=null){
    if(!Array.isArray(inputBars)||inputBars.length<100)throw new Error('At least 100 closed candles are required for Elliott and Harmonic analysis.');
    const bars=inputBars.filter(b=>b&&['time','open','high','low','close','volume'].every(k=>Number.isFinite(Number(b[k]))));
    if(bars.length<100)throw new Error('Not enough valid closed candles for the two-pattern analysis.');
    for(let i=0;i<bars.length;i++){
      const b=bars[i];
      if(!(b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high))||(Number(b.volume??0)<0))
        throw new Error('Invalid OHLCV candle at index '+i+'.');
      if(i&&b.time<=bars[i-1].time)throw new Error('Candles must be strictly chronological with no duplicate timestamps.');
    }
    const last=bars.length-1,price=bars[last].close,atr=atrSeries(bars);
    const wave=waveAnalysis?.candidate||null;
    const harmonic=window.WavePilotHarmonic?.analyze?window.WavePilotHarmonic.analyze(bars):null;
    const candidates=[],strategyDiagnostics=[];
    let waveStatus='NO SETUP',waveReason='No valid five-wave Elliott impulse was found on the latest closed-candle sample.';
    if(wave){
      if(wave.fresh===false){waveStatus='FILTERED';waveReason='The Elliott Wave 5 pivot is stale and was excluded.';}
      else if(!['A','B'].includes(wave.fibQuality?.grade)){waveStatus='FILTERED';waveReason='Elliott candidate Grade '+(wave.fibQuality?.grade||'C')+' is below the A/B quality filter.';}
      else{
        const plan=window.WavePilotEngine?.buildTradePlan?.(bars,wave);
        if(plan?.valid){
          waveStatus='CONFIRMED';
          waveReason='Fresh '+wave.direction+' Elliott impulse · Grade '+wave.fibQuality.grade+' · Fibonacci and structural rules passed.';
          candidates.push({id:'elliott-wave',label:'Elliott Wave + Fibonacci',direction:wave.direction,
            score:Number(wave.qualityScore)||0,reason:waveReason,plan,candidate:wave});
        }else{waveStatus='FILTERED';waveReason=plan?.reason||'Elliott trade-plan validation did not pass.';}
      }
    }
    strategyDiagnostics.push({id:'elliott-wave',label:'Elliott Wave + Fibonacci',status:waveStatus,
      triggered:waveStatus==='CONFIRMED',direction:waveStatus==='CONFIRMED'?wave.direction:null,
      score:waveStatus==='CONFIRMED'?Number(wave.qualityScore)||0:null,reason:waveReason});
    if(harmonic?.best){
      const h=harmonic.best;
      const valid=Number.isFinite(h.entry)&&Number.isFinite(h.stop)&&
        Number.isFinite(h.targets?.target1)&&Number.isFinite(h.targets?.target2)&&Number.isFinite(h.targets?.target3);
      if(valid){
        const reason='Confirmed '+h.pattern+' XABCD ratios with a closed-candle reversal; rule-fit score '+h.score+'/100.';
        candidates.push({id:'harmonic',label:'Harmonic '+h.pattern,direction:h.direction,score:Number(h.score)||0,
          reason,pattern:h.pattern,harmonic:h});
        strategyDiagnostics.push({id:'harmonic',label:'Harmonic XABCD',status:'CONFIRMED',triggered:true,
          direction:h.direction,score:h.score,reason});
      }else{
        strategyDiagnostics.push({id:'harmonic',label:'Harmonic XABCD',status:'FILTERED',triggered:false,
          direction:null,score:null,reason:'A harmonic candidate was found, but its entry, stop or target levels failed validation.'});
      }
    }else{
      strategyDiagnostics.push({id:'harmonic',label:'Harmonic XABCD',status:'NO SETUP',triggered:false,
        direction:null,score:null,reason:'No completed XABCD pattern passed ratio, pivot and closed-candle reversal checks.'});
    }
    candidates.sort((a,b)=>b.score-a.score);
    const bullish=candidates.filter(x=>x.direction==='bullish'),bearish=candidates.filter(x=>x.direction==='bearish');
    let decision='WAIT',selected=null,reason='Neither Elliott Wave nor Harmonic Pattern has confirmed a qualifying setup.';
    if(bullish.length&&bearish.length){
      reason='Elliott Wave and Harmonic Pattern evidence conflict in direction. WAIT until the structure resolves.';
    }else if(candidates.length){
      selected=candidates[0];
      decision=selected.direction==='bullish'?'BUY':'SELL';
      reason=candidates.length===2
        ?'Elliott Wave and Harmonic Pattern confirm the same '+selected.direction+' direction. Strongest rule-fit setup: '+selected.label+'.'
        :'A qualifying '+selected.label+' setup confirmed '+selected.direction+'. The other method did not independently confirm a setup.';
    }
    const selectedPlan=selected?.id==='harmonic'?selected.harmonic:selected?.plan;
    const output={
      candlesUsed:bars.length,lastCandleTime:bars[last].time,price,atr,
      harmonic,waveDiagnostics:wave?{
        direction:wave.direction,grade:wave.fibQuality?.grade||null,qualityScore:wave.qualityScore??null,
        higherTimeframe:wave.higherTimeframe?{trend:wave.higherTimeframe.trend,aligned:wave.higherTimeframe.aligned,conflict:wave.higherTimeframe.conflict}:null,
        correction:waveAnalysis?.correction?{status:waveAnalysis.correction.status,pattern:waveAnalysis.correction.pattern,note:waveAnalysis.correction.note}:null,
        fibonacciTargets:waveAnalysis?.fibonacciTargets||null
      }:null,
      strategies:candidates,ranked:candidates,strategyDiagnostics,
      counts:{bullish:bullish.length,bearish:bearish.length,total:candidates.length},
      directionalEvidence:{bullish:bullish.length,bearish:bearish.length,dominant:bullish.length&&!bearish.length?'bullish':bearish.length&&!bullish.length?'bearish':null,
        bullishFamilies:bullish.map(x=>x.id),bearishFamilies:bearish.map(x=>x.id)},
      selector:{
        decision,selected,agreement:candidates.length===2&&bullish.length!==bearish.length?2:selected?1:0,
        opposition:bullish.length&&bearish.length?1:0,
        agreementFamilies:selected?(candidates.length===2?['elliott-wave','harmonic']:[selected.id]):[],
        reason,
        entry:selected?(selected.id==='harmonic'?selected.harmonic.entry:selected.plan.entry):null,
        stop:selected?(selected.id==='harmonic'?selected.harmonic.stop:selected.plan.stop):null,
        target1:selected?(selected.id==='harmonic'?selected.harmonic.targets.target1:selected.plan.tp1):null,
        target2:selected?(selected.id==='harmonic'?selected.harmonic.targets.target2:selected.plan.tp2):null,
        target3:selected?(selected.id==='harmonic'?selected.harmonic.targets.target3:selected.plan.tp3):null,
        planType:selected?.id==='harmonic'?'HARMONIC PRZ':'ELLIOTT IMPULSE'
      }
    };
    return output;
  }
  window.WavePilotStrategies={analyze};
})();

/* Two-method diagnostic panel. */
const initStrategyScanUI=()=>{
  const button=document.getElementById('strategy-run');
  const status=document.getElementById('strategy-status');
  const results=document.getElementById('strategy-results');
  if(!button||!status||!results)return;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=value=>value===null||value===undefined||value===''?'—':Number.isFinite(Number(value))?Number(value).toLocaleString('en-US',{maximumFractionDigits:4}):'—';
  button.addEventListener('click',async()=>{
    if(button.disabled)return;
    const market=document.getElementById('analysis-market')?.value||'spot';
    const symbol=(document.getElementById('analysis-asset')?.value||'BTCUSDT').trim().toUpperCase();
    const interval=document.getElementById('analysis-time')?.value||'1h';
    const style=document.getElementById('analysis-style')?.value||'conservative';
    const futures=market==='futures';
    const base=futures?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
    button.disabled=true;button.textContent='Analysing…';status.textContent='Loading completed Binance candles…';
    try{
      const response=await fetch(base+'?symbol='+encodeURIComponent(symbol)+'&interval='+encodeURIComponent(interval)+'&limit=500');
      if(!response.ok)throw new Error('Binance candle request failed (HTTP '+response.status+').');
      const raw=await response.json(),now=Date.now();
      const bars=raw.filter(k=>Number(k[6])<now).map(k=>({time:Number(k[0]),closeTime:Number(k[6]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
      if(bars.length<100)throw new Error('Only '+bars.length+' completed candles are available; at least 100 are required.');
      let wave=null;
      if(window.WavePilotEngine?.analyze){
        const higherMap={'1m':'5m','3m':'15m','5m':'30m','15m':'1h','30m':'2h','1h':'4h','2h':'1d','4h':'1d','6h':'1d','8h':'1d','12h':'1d','1d':'1w','3d':'1w','1w':'1M'};
        const higherInterval=higherMap[interval];let higherTimeframeBars=null;
        if(higherInterval){
          try{
            const hr=await fetch(base+'?symbol='+encodeURIComponent(symbol)+'&interval='+encodeURIComponent(higherInterval)+'&limit=500');
            if(hr.ok){const hraw=await hr.json();higherTimeframeBars=hraw.filter(k=>Number(k[6])<Date.now()).map(k=>({time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));if(higherTimeframeBars.length<100)higherTimeframeBars=null;}
          }catch(error){console.warn('Higher-timeframe Elliott context unavailable:',error);}
        }
        wave=window.WavePilotEngine.analyze(bars,{style,higherTimeframeBars});
      }
      const report=window.WavePilotStrategies.analyze(bars,wave),s=report.selector,selected=s.selected;
      const statusClass=s.decision==='BUY'?'success':s.decision==='SELL'?'danger':'warning';
      const rows=report.strategyDiagnostics.map(x=>'<div class="strategy-row"><div><b>'+esc(x.label)+'</b><small>'+esc(x.reason)+'</small></div><span class="strategy-score">'+esc(x.status)+'</span>'+(x.direction?'<span class="strategy-side '+(x.direction==='bullish'?'buy':'sell')+'">'+(x.direction==='bullish'?'BUY':'SELL')+'</span>':'')+'</div>').join('');
      const wd=report.waveDiagnostics,wh=report.harmonic?.best;
      const wavePanel=wd?'<div class="strategy-wave-context"><h4>Elliott Wave + Fibonacci</h4><p><b>Impulse:</b> '+esc(wd.direction)+' · Grade '+esc(wd.grade||'—')+' · Quality '+fmt(wd.qualityScore)+'</p><p><b>Higher-timeframe Elliott structure:</b> '+(wd.higherTimeframe?esc(wd.higherTimeframe.trend)+(wd.higherTimeframe.aligned?' · aligned':wd.higherTimeframe.conflict?' · conflicting':' · mixed'):'Unavailable')+'</p><p><b>ABC:</b> '+(wd.correction?esc(wd.correction.status)+' · '+esc(wd.correction.pattern||'not classified'):'No confirmed correction')+'</p><p>'+esc(wd.correction?.note||'Correction diagnostics are not available.')+'</p></div>':'<div class="strategy-wave-context"><h4>Elliott Wave + Fibonacci</h4><p>No valid five-wave candidate passed the current structural and freshness filters.</p></div>';
      const harmonicPanel=wh?'<div class="strategy-wave-context"><h4>Harmonic Pattern · '+esc(wh.pattern)+'</h4><p><b>Direction:</b> '+esc(wh.direction.toUpperCase())+' · <b>Rule-fit:</b> '+fmt(wh.score)+'/100</p><p><b>Ratios:</b> B/XA '+fmt(wh.ratios.bOfXA*100)+'% · C/AB '+fmt(wh.ratios.cOfAB*100)+'% · D/XA '+fmt(wh.ratios.dOfXA*100)+'% · CD/BC '+fmt(wh.ratios.cdOfBC)+'x</p><p><b>PRZ / D:</b> '+fmt(wh.potentialReversalZone.price)+' · <b>Entry:</b> '+fmt(wh.entry)+' · <b>Stop:</b> '+fmt(wh.stop)+'</p><p><b>Targets:</b> '+fmt(wh.targets.target1)+' / '+fmt(wh.targets.target2)+' / '+fmt(wh.targets.target3)+'</p><p>'+esc(wh.note)+'</p></div>':'<div class="strategy-wave-context"><h4>Harmonic XABCD</h4><p>No completed XABCD pattern passed ratio and closed-candle reversal confirmation.</p></div>';
      const plan=selected?'<div class="strategy-levels"><div><small>ENTRY</small><b>'+fmt(s.entry)+'</b></div><div><small>STOP</small><b>'+fmt(s.stop)+'</b></div><div><small>TARGET 1</small><b>'+fmt(s.target1)+'</b></div><div><small>TARGET 2</small><b>'+fmt(s.target2)+'</b></div><div><small>TARGET 3</small><b>'+fmt(s.target3)+'</b></div></div>':'';
      results.className='strategy-output';
      results.innerHTML='<div class="strategy-summary"><div><small>METHODS</small><b>2 ONLY</b></div><div><small>QUALIFIED SETUPS</small><b>'+report.counts.total+'</b></div><div><small>CLOSED CANDLES</small><b>'+report.candlesUsed+'</b></div></div>'+
        '<div class="strategy-decision '+statusClass+'"><div><small>ELLIOTT + HARMONIC SELECTOR</small><h3>'+esc(s.decision)+' · '+(selected?esc(selected.label):'NO TRADE')+'</h3><p>'+esc(s.reason)+'</p></div><span>'+s.agreement+' confirmed</span></div>'+plan+wavePanel+harmonicPanel+
        '<h4>Only active analysis methods</h4><div class="strategy-list">'+rows+'</div>'+
        '<p class="strategy-disclaimer">Closed candles only · '+bars.length+' candles · '+esc(symbol)+' · '+esc(interval)+' · Binance '+(futures?'USDⓈ-M Futures':'Spot')+'. Elliott and Harmonic scores are rule-fit measures, not probabilities. No exchange orders are placed.</p>';
      window.WavePilotStrategies.lastReport={report,market,symbol,interval,scannedAt:Date.now()};
      window.dispatchEvent(new CustomEvent('wavepilot:strategy-report',{detail:window.WavePilotStrategies.lastReport}));
      status.textContent='Two-method scan complete · closed candles only · last closed candle '+new Date(report.lastCandleTime).toLocaleString()+'.';
    }catch(error){
      status.textContent='Analysis failed: '+error.message;
      results.className='empty-state';results.textContent='No decision generated. Check the market data and try again.';
    }finally{button.disabled=false;button.textContent='Run Elliott + Harmonic Analysis';}
  });
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initStrategyScanUI,{once:true});
else initStrategyScanUI();
