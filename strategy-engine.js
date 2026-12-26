/* WavePilot AI — transparent multi-strategy selector v1.
   Indicator rules are deterministic heuristics, not machine learning or validated profitability claims.
   Signals use closed candles only. No exchange orders are placed. */
(() => {
  'use strict';
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : null;
  const ema = (xs, period) => {
    if (xs.length < period) return [];
    const k=2/(period+1), out=[];
    let prev=mean(xs.slice(0,period));
    for(let i=0;i<xs.length;i++){
      if(i<period-1){out.push(null);continue;}
      if(i===period-1){out.push(prev);continue;}
      prev=xs[i]*k+prev*(1-k);out.push(prev);
    }
    return out;
  };
  const smaAt = (xs,i,n) => i+1<n?null:mean(xs.slice(i+1-n,i+1));
  function rsiSeries(closes,n=14){
    const out=Array(closes.length).fill(null);if(closes.length<=n)return out;
    let up=0,down=0;
    for(let i=1;i<=n;i++){const d=closes[i]-closes[i-1];if(d>0)up+=d;else down-=d;}
    let avgUp=up/n,avgDown=down/n;
    out[n]=avgDown===0?100:100-100/(1+avgUp/avgDown);
    for(let i=n+1;i<closes.length;i++){const d=closes[i]-closes[i-1];avgUp=((avgUp*(n-1))+Math.max(d,0))/n;avgDown=((avgDown*(n-1))+Math.max(-d,0))/n;out[i]=avgDown===0?100:100-100/(1+avgUp/avgDown);}
    return out;
  }
  function atrSeries(bars,n=14){
    const tr=bars.map((b,i)=>i===0?b.high-b.low:Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)));
    const out=Array(bars.length).fill(null);if(bars.length<=n)return out;
    let v=mean(tr.slice(1,n+1));out[n]=v;
    for(let i=n+1;i<bars.length;i++){v=(v*(n-1)+tr[i])/n;out[i]=v;}
    return out;
  }
  function adxAt(bars,n=14){
    if(bars.length<n*2+2)return null;
    const trs=[],plus=[],minus=[];
    for(let i=1;i<bars.length;i++){
      const up=bars[i].high-bars[i-1].high,down=bars[i-1].low-bars[i].low;
      plus.push(up>down&&up>0?up:0);minus.push(down>up&&down>0?down:0);
      trs.push(Math.max(bars[i].high-bars[i].low,Math.abs(bars[i].high-bars[i-1].close),Math.abs(bars[i].low-bars[i-1].close)));
    }
    const dx=[];
    for(let i=n-1;i<trs.length;i++){
      const tr=mean(trs.slice(i-n+1,i+1)),p=mean(plus.slice(i-n+1,i+1)),m=mean(minus.slice(i-n+1,i+1));
      const pdi=tr?p/tr*100:0,mdi=tr?m/tr*100:0,den=pdi+mdi;
      dx.push(den?Math.abs(pdi-mdi)/den*100:0);
    }
    return dx.length>=n?mean(dx.slice(-n)):null;
  }
  function bollinger(closes,n=20,mult=2){
    if(closes.length<n)return null;
    const w=closes.slice(-n),mid=mean(w),variance=mean(w.map(x=>(x-mid)**2)),sd=Math.sqrt(variance);
    return {mid,upper:mid+mult*sd,lower:mid-mult*sd,width:mid?(4*sd/mid):null};
  }
  function dailyVwap(bars){
    let day='',pv=0,vol=0,value=null;
    for(const b of bars){
      const d=new Date(b.time).toISOString().slice(0,10);
      if(d!==day){day=d;pv=0;vol=0;}
      const typical=(b.high+b.low+b.close)/3,v=Math.max(0,Number(b.volume)||0);
      pv+=typical*v;vol+=v;value=vol?pv/vol:b.close;
    }
    return value;
  }
  function push(out,id,label,direction,score,reason){
    out.push({id,label,direction,score,reason});
  }
  function analyze(inputBars,waveAnalysis=null){
    if(!Array.isArray(inputBars)||inputBars.length<220)throw new Error('At least 220 closed candles are required for the multi-strategy scan.');
    const bars=inputBars.filter(b=>b&&[b.open,b.high,b.low,b.close,b.volume,b.time].every(Number.isFinite));
    if(bars.length<220)throw new Error('Not enough valid closed candles for strategy analysis.');
    // Reject malformed or out-of-order OHLC data instead of silently scoring it.
    for(let i=0;i<bars.length;i++){
      const b=bars[i];
      if(!(b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high)&&b.volume>=0))
        throw new Error('Invalid OHLCV candle at index '+i+'.');
      if(i&&b.time<=bars[i-1].time)throw new Error('Candles must be strictly chronological with no duplicate timestamps.');
    }
    const closes=bars.map(b=>b.close),last=bars.length-1,price=closes[last];
    const e20=ema(closes,20),e50=ema(closes,50),e200=ema(closes,200),rsi=rsiSeries(closes),atr=atrSeries(bars);
    const a=atr[last],adx=adxAt(bars),bb=bollinger(closes),vwap=dailyVwap(bars);
    const volAvg=smaAt(bars.map(b=>b.volume),last,20),volRatio=volAvg>0?bars[last].volume/volAvg:null;
    const prevHigh=Math.max(...bars.slice(-21,-1).map(b=>b.high)),prevLow=Math.min(...bars.slice(-21,-1).map(b=>b.low));
    const prevHigh5=Math.max(...bars.slice(-6,-1).map(b=>b.high)),prevLow5=Math.min(...bars.slice(-6,-1).map(b=>b.low));
    const cur=bars[last],prev=bars[last-1],prior=bars[last-2];
    const trend=adx!==null&&adx>=25?'TRENDING':adx!==null&&adx<=18?'RANGING':'TRANSITION';
    const volatilityPct=a/price*100;
    const regime=volatilityPct>=2.5?'HIGH VOLATILITY':trend;
    const candidates=[];
    // 1) EMA trend following: aligned 20/50/200 structure, price on the correct side, ADX confirmation.
    if(e20[last]&&e50[last]&&e200[last]&&adx!==null&&adx>=20){
      if(e20[last]>e50[last]&&e50[last]>e200[last]&&price>e20[last]&&cur.low<=e20[last]+a*.25)
        push(candidates,'ema-trend','EMA trend pullback','bullish',3,'EMA 20 > 50 > 200; price reclaimed/held EMA 20; ADX '+adx.toFixed(1)+'.');
      if(e20[last]<e50[last]&&e50[last]<e200[last]&&price<e20[last]&&cur.high>=e20[last]-a*.25)
        push(candidates,'ema-trend','EMA trend pullback','bearish',3,'EMA 20 < 50 < 200; price rejected/held below EMA 20; ADX '+adx.toFixed(1)+'.');
    }
    // 2) Donchian breakout uses prior 20 bars only, preventing current-bar look-ahead.
    if(adx!==null&&adx>=16&&volRatio!==null&&volRatio>=1.15){
      if(cur.close>prevHigh)push(candidates,'donchian','Donchian breakout','bullish',4,'Closed above the previous 20-candle high with relative volume '+volRatio.toFixed(2)+'x.');
      if(cur.close<prevLow)push(candidates,'donchian','Donchian breakout','bearish',4,'Closed below the previous 20-candle low with relative volume '+volRatio.toFixed(2)+'x.');
    }
    // 3) Mean reversion is disabled in strong trends.
    if(adx!==null&&adx<20&&bb&&rsi[last]!==null){
      if(cur.low<=bb.lower&&cur.close>cur.open&&rsi[last]<=35)
        push(candidates,'mean-reversion','Bollinger + RSI mean reversion','bullish',3,'Lower-band rejection, bullish candle and RSI '+rsi[last].toFixed(1)+' in a non-trending regime.');
      if(cur.high>=bb.upper&&cur.close<cur.open&&rsi[last]>=65)
        push(candidates,'mean-reversion','Bollinger + RSI mean reversion','bearish',3,'Upper-band rejection, bearish candle and RSI '+rsi[last].toFixed(1)+' in a non-trending regime.');
    }
    // 4) Daily VWAP pullback. VWAP resets at UTC day boundaries.
    if(a&&e20[last]&&e50[last]){
      if(e20[last]>e50[last]&&cur.low<=vwap+a*.12&&cur.close>vwap&&cur.close>cur.open)
        push(candidates,'vwap-pullback','VWAP pullback','bullish',3,'Bullish EMA alignment and candle reclaimed daily VWAP.');
      if(e20[last]<e50[last]&&cur.high>=vwap-a*.12&&cur.close<vwap&&cur.close<cur.open)
        push(candidates,'vwap-pullback','VWAP pullback','bearish',3,'Bearish EMA alignment and candle rejected daily VWAP.');
    }
    // 5) Liquidity sweep: wick beyond the previous range followed by a close back inside.
    if(a&&rsi[last]!==null){
      if(cur.low<prevLow&&cur.close>prevLow&&cur.close>cur.open&&rsi[last]<48)
        push(candidates,'liquidity-sweep','Liquidity sweep + reclaim','bullish',3,'Swept the prior 20-candle low and closed back above it.');
      if(cur.high>prevHigh&&cur.close<prevHigh&&cur.close<cur.open&&rsi[last]>52)
        push(candidates,'liquidity-sweep','Liquidity sweep + rejection','bearish',3,'Swept the prior 20-candle high and closed back below it.');
    }
    // 6) MACD momentum shift with RSI confirmation.
    const m12=ema(closes,12),m26=ema(closes,26),macd=closes.map((_,i)=>m12[i]!==null&&m26[i]!==null?m12[i]-m26[i]:null);
    const firstMacd=macd.findIndex(Number.isFinite),signalTail=firstMacd>=0?ema(macd.slice(firstMacd),9):[],sig=Array(closes.length).fill(null);signalTail.forEach((v,i)=>{sig[firstMacd+i]=v;});const hist=macd.map((x,i)=>x===null||sig[i]===null?null:x-sig[i]);
    if(last>1&&hist[last]!==null&&hist[last-1]!==null&&rsi[last]!==null){
      if(hist[last]>0&&hist[last-1]<=0&&rsi[last]>=52)
        push(candidates,'macd-momentum','MACD + RSI momentum','bullish',2,'MACD histogram crossed positive with RSI confirmation.');
      if(hist[last]<0&&hist[last-1]>=0&&rsi[last]<=48)
        push(candidates,'macd-momentum','MACD + RSI momentum','bearish',2,'MACD histogram crossed negative with RSI confirmation.');
    }
    // 7) Smart Money Concepts: confirmed structure breaks, CHoCH, liquidity sweeps, FVG and order blocks.
    const smc=window.WavePilotSMC?.analyze?window.WavePilotSMC.analyze(bars):null;
    if(smc?.candidate)push(candidates,'smc','Smart Money Concepts',smc.candidate.direction,smc.candidate.score,
      smc.candidate.reasons.join(' ')+' Location: '+smc.candidate.zone+'.');
    // 8) Harmonic XABCD patterns: only confirmed pivots plus a closed-candle reversal qualify.
    const harmonic=window.WavePilotHarmonic?.analyze?window.WavePilotHarmonic.analyze(bars):null;
    if(harmonic?.best)push(candidates,'harmonic','Harmonic '+harmonic.best.pattern,harmonic.best.direction,4,
      'Confirmed '+harmonic.best.pattern+' XABCD ratios and closed-candle reversal; rule-fit score '+harmonic.best.score+'/100.');
    // 9) Elliott Wave remains an independent structural input, never fabricated.
    const wave=waveAnalysis?.candidate;
    const waveContext=wave?.higherTimeframe||waveAnalysis?.multiTimeframe?.[wave?.direction]||null;
    const waveCorrection=waveAnalysis?.correction||null;
    const waveFibTargets=waveAnalysis?.fibonacciTargets||null;
    if(wave&&wave.fresh!==false&&wave.fibQuality&&['A','B'].includes(wave.fibQuality.grade)){
      // Higher-timeframe alignment strengthens the Elliott evidence; a clear conflict reduces its weight.
      // It never counts as a separate family and never creates a signal by itself.
      const waveScore=waveContext?.conflict?1:waveContext?.aligned?3:2;
      const htfText=!waveContext?'Higher-timeframe context unavailable.':
        waveContext.conflict?'Higher timeframe conflicts ('+waveContext.trend+').':
        waveContext.aligned?'Higher timeframe aligns ('+waveContext.trend+').':
        'Higher timeframe is mixed ('+waveContext.trend+').';
      const correctionText=waveCorrection?.status==='candidate'?
        ' ABC candidate: '+waveCorrection.pattern+'.':
        waveCorrection?.status==='forming'?' ABC pattern is still forming or ratios are inconclusive.':' No confirmed ABC pattern.';
      push(candidates,'elliott-wave','Elliott Wave structure',wave.direction,waveScore,
        'Confirmed impulse structure, Fibonacci grade '+wave.fibQuality.grade+'. '+htfText+correctionText);
    }
    const bulls=candidates.filter(x=>x.direction==='bullish'),bears=candidates.filter(x=>x.direction==='bearish');
    // Correlated indicators are grouped so one underlying market fact cannot masquerade as several confirmations.
    const familyOf=id=>({
      'ema-trend':'trend','vwap-pullback':'trend',
      'donchian':'breakout','mean-reversion':'reversion',
      'liquidity-sweep':'structure','smc':'structure',
      'elliott-wave':'wave','harmonic':'harmonic','macd-momentum':'momentum'
    }[id]||id);
    const scoreSide=side=>{
      const groups=new Map();
      for(const item of candidates.filter(x=>x.direction===side)){
        const family=familyOf(item.id),prior=groups.get(family);
        if(!prior)groups.set(family,{family,score:item.score,items:[item]});
        else{
          prior.items.push(item);
          if(item.score>prior.score)prior.score=item.score;
        }
      }
      // SMC and the legacy sweep detector may describe the same sweep; retain only the strongest structure evidence.
      const structure=groups.get('structure');
      if(structure&&smc?.candidate?.liquiditySweep&&structure.items.some(x=>x.id==='smc')&&structure.items.some(x=>x.id==='liquidity-sweep')){
        structure.score=Math.max(1,structure.score-1);
      }
      return {groups:[...groups.values()],score:[...groups.values()].reduce((sum,g)=>sum+g.score,0)};
    };
    const bullEvidence=scoreSide('bullish'),bearEvidence=scoreSide('bearish');
    const bullScore=bullEvidence.score,bearScore=bearEvidence.score;
    const ranked=candidates.slice().sort((x,y)=>y.score-x.score);
    // Expose every strategy check without changing selector scoring.
    const candidateById=new Map(candidates.map(item=>[item.id,item]));
    const strategyDiagnostics=[
      {id:'ema-trend',label:'EMA Trend',notTriggered:'EMA alignment, ADX confirmation and retest conditions did not all qualify.'},
      {id:'donchian',label:'Donchian Breakout',notTriggered:'No previous-20-candle breakout with required ADX and relative volume.'},
      {id:'mean-reversion',label:'Bollinger + RSI',notTriggered:'No outer-band rejection with RSI confirmation in a non-trending regime.'},
      {id:'vwap-pullback',label:'VWAP Pullback',notTriggered:'No VWAP reclaim/rejection with EMA alignment.'},
      {id:'liquidity-sweep',label:'Liquidity Sweep',notTriggered:'No qualifying range sweep, reclaim/rejection and RSI confirmation.'},
      {id:'macd-momentum',label:'MACD + RSI Momentum',notTriggered:'No fresh MACD histogram zero-cross with RSI confirmation.'},
      {id:'smc',label:'Smart Money Concepts',notTriggered:'No SMC candidate passed structural trigger, score and location filters.'},
      {id:'harmonic',label:'Harmonic XABCD',notTriggered:'No completed XABCD pattern passed ratio, pivot and reversal confirmation checks.'},
      {id:'elliott-wave',label:'Elliott Wave + Fibonacci',notTriggered:'No fresh Grade A/B Elliott candidate qualified.'}
    ].map(item=>{
      const hit=candidateById.get(item.id);
      if(hit)return {...item,status:'TRIGGERED',triggered:true,direction:hit.direction,score:hit.score,reason:hit.reason};
      if(item.id==='harmonic'&&harmonic){
        return {...item,status:'NO SETUP',triggered:false,direction:null,score:null,reason:item.notTriggered};
      }
      if(item.id==='smc'&&smc){
        const observations=smc.signals||[];
        return {...item,status:observations.length?'CONTEXT ONLY':'NO SETUP',triggered:false,direction:null,score:null,reason:observations.length?observations.map(x=>x.detail).join(' '):item.notTriggered};
      }
      if(item.id==='elliott-wave'&&waveAnalysis?.candidate){
        const wc=waveAnalysis.candidate;
        const reason=wc.fresh===false?'Candidate is stale and was excluded.':(!['A','B'].includes(wc.fibQuality?.grade)?'Candidate grade '+(wc.fibQuality?.grade||'unavailable')+' is below the A/B filter.':item.notTriggered);
        return {...item,status:'FILTERED',triggered:false,direction:wc.direction||null,score:null,reason};
      }
      return {...item,status:item.id==='smc'&&!smc?'ENGINE UNAVAILABLE':'NO SETUP',triggered:false,direction:null,score:null,reason:item.id==='smc'&&!smc?'SMC module is not loaded.':item.notTriggered};
    });
    const dominant=bullScore>bearScore?'bullish':bearScore>bullScore?'bearish':null;
    const aligned=dominant==='bullish'?bullEvidence:dominant==='bearish'?bearEvidence:null;
    const opposingEvidence=dominant==='bullish'?bearEvidence:dominant==='bearish'?bullEvidence:null;
    const agree=aligned?.groups.length||0;
    const opposing=opposingEvidence?.groups.length||0;
    const best=dominant?ranked.find(x=>x.direction===dominant)||null:null;
    const highVol=volatilityPct>=2.5;
    let selected=null,decision='WAIT',decisionReason='No strategy produced a qualifying closed-candle setup.';
    if(highVol){decisionReason='Volatility filter: ATR is '+volatilityPct.toFixed(2)+'% of price. Wait for conditions to normalize.';}
    else if(bullScore===0&&bearScore===0){decisionReason='No strategy triggered on the latest closed candle. Wait for a qualifying setup.';}
    else if(!dominant||bullScore===bearScore){decisionReason='Bullish and bearish independent strategy families are tied. No trade selected.';}
    else if(opposing>=2||Math.max(bullScore,bearScore)-Math.min(bullScore,bearScore)<2){decisionReason='Independent strategy evidence is mixed or too close. No trade selected.';}
    else if(best&&Math.max(bullScore,bearScore)>=5&&agree>=2&&opposing<=1){
      selected=best;decision=dominant==='bullish'?'BUY':'SELL';
      decisionReason=agree+' independent evidence families align ('+aligned.groups.map(g=>g.family).join(', ')+'). Score '+Math.max(bullScore,bearScore)+' vs '+Math.min(bullScore,bearScore)+' opposing; strongest valid setup: '+best.label+'.';
    }else if(best){decisionReason='Insufficient independent confluence: '+agree+' evidence families and directional score '+Math.max(bullScore,bearScore)+'. WAIT until at least two independent families confirm.';}
    const riskStop=a?price+(decision==='BUY'?-1.5:1.5)*a:null;
    const risk=Math.abs(price-(riskStop??price));
    const selectedHarmonic=selected?.id==='harmonic'?harmonic?.best:null;
    const output={
      candlesUsed:bars.length,lastCandleTime:cur.time,price,regime,trend,adx,atr:a,atrPercent:volatilityPct,
      rsi:rsi[last],volumeRatio:volRatio,vwap,smc,harmonic,strategies:candidates,ranked,strategyDiagnostics,
      waveDiagnostics:wave?{direction:wave.direction,grade:wave.fibQuality?.grade||null,qualityScore:wave.qualityScore??null,higherTimeframe:waveContext?{trend:waveContext.trend,aligned:waveContext.aligned,conflict:waveContext.conflict}:null,correction:waveCorrection?{status:waveCorrection.status,pattern:waveCorrection.pattern,note:waveCorrection.note}:null,fibonacciTargets:waveFibTargets?{wave3:waveFibTargets.wave3ExtensionFromWave2,wave4:waveFibTargets.wave4RetracementFromWave3,wave5:waveFibTargets.wave5ProjectionFromWave4}:null}:null,
      counts:{bullish:bulls.length,bearish:bears.length,total:candidates.length},
      directionalEvidence:{bullish:bullScore,bearish:bearScore,dominant,
        bullishFamilies:bullEvidence.groups.map(g=>g.family),bearishFamilies:bearEvidence.groups.map(g=>g.family)},
      selector:{decision,selected,agreement:agree,opposition:opposing,agreementFamilies:aligned?.groups.map(g=>g.family)||[],reason:decisionReason,
        entry:selected?(selectedHarmonic?.entry??price):null,stop:selected?(selectedHarmonic?.stop??riskStop):null,
        target1:selected?(selectedHarmonic?.targets?.target1??price+(selected.direction==='bullish'?1:-1)*risk):null,
        target2:selected?(selectedHarmonic?.targets?.target2??price+(selected.direction==='bullish'?2:-2)*risk):null,
        target3:selected?(selectedHarmonic?.targets?.target3??price+(selected.direction==='bullish'?3:-3)*risk):null,
        planType:selectedHarmonic?'HARMONIC PRZ':'ATR R-MULTIPLE'}
    };
    return output;
  }
  window.WavePilotStrategies={analyze};
})();


/* Browser UI: fetches a fresh closed-candle sample and presents the selector output. */
const initStrategyScanUI=()=>{
  const button=document.getElementById('strategy-run');
  const status=document.getElementById('strategy-status');
  const results=document.getElementById('strategy-results');
  if(!button||!status||!results)return;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=value=>value===null||value===undefined||value===''?'—':Number.isFinite(Number(value))?Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
  const fmtPrice=value=>value===null||value===undefined||value===''?'—':Number.isFinite(Number(value))?Number(value).toLocaleString('en-US',{maximumFractionDigits:8}):'—';
  button.addEventListener('click',async()=>{
    const market=document.getElementById('analysis-market')?.value||'spot';
    const symbol=document.getElementById('analysis-asset')?.value||'BTCUSDT';
    const interval=document.getElementById('analysis-time')?.value||'15m';
    if(market==='forex'){status.textContent='Forex scanning is unavailable until a licensed OHLC data provider is connected. No Forex signal was generated.';results.textContent='WAIT · Forex data provider required.';return;}
    button.disabled=true;button.textContent='Analyzing strategies…';status.textContent='Downloading Binance candles and removing any still-forming candle…';results.textContent='Calculating indicators and market regime…';
    try{
      const base=market==='futures'?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
      const response=await fetch(base+'?symbol='+encodeURIComponent(symbol)+'&interval='+encodeURIComponent(interval)+'&limit=500');
      if(!response.ok)throw new Error('Binance returned HTTP '+response.status);
      const raw=await response.json(),now=Date.now();
      const bars=raw.filter(k=>Number(k[6])<now).map(k=>({time:Number(k[0]),closeTime:Number(k[6]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
      if(bars.length<220)throw new Error('Only '+bars.length+' closed candles available; at least 220 are required.');
      let wave=null;
      try{
        if(window.WavePilotEngine?.analyze){
          const higherMap={'1m':'5m','3m':'15m','5m':'30m','15m':'1h','30m':'2h','1h':'4h','2h':'1d','4h':'1d','6h':'1d','8h':'1d','12h':'1d','1d':'1w','3d':'1w','1w':'1M'};
          const higherInterval=higherMap[interval];let higherTimeframeBars=null;
          if(higherInterval){
            try{
              const higherResponse=await fetch(base+'?symbol='+encodeURIComponent(symbol)+'&interval='+encodeURIComponent(higherInterval)+'&limit=500');
              if(!higherResponse.ok)throw new Error('Higher-timeframe HTTP '+higherResponse.status);
              const higherRaw=await higherResponse.json();
              higherTimeframeBars=higherRaw.filter(k=>Number(k[6])<Date.now()).map(k=>({time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
              if(higherTimeframeBars.length<100)throw new Error('Not enough completed higher-timeframe candles');
            }catch(higherError){higherTimeframeBars=null;console.warn('Selector higher-timeframe context unavailable:',higherError);}
          }
          wave=window.WavePilotEngine.analyze(bars,{style:document.getElementById('analysis-style')?.value||'conservative',higherTimeframeBars});
        }
      }catch(e){console.warn('Elliott input unavailable for selector:',e);}
      const report=window.WavePilotStrategies.analyze(bars,wave);
      const s=report.selector,selected=s.selected;
      const decisionClass=s.decision==='BUY'?'success':s.decision==='SELL'?'danger':'warning';
      const rows=report.ranked.length?report.ranked.map(x=>'<div class="strategy-row"><div><b>'+esc(x.label)+'</b><small>'+esc(x.reason)+'</small></div><span class="strategy-side '+(x.direction==='bullish'?'buy':'sell')+'">'+(x.direction==='bullish'?'BUY':'SELL')+'</span><span class="strategy-score">'+x.score+' pts</span></div>').join(''):'<div class="empty-state">No individual strategy triggered on the latest closed candle.</div>';
      const diagnosticRows=report.strategyDiagnostics.map(x=>'<div class="strategy-row"><div><b>'+esc(x.label)+'</b><small>'+esc(x.reason)+'</small></div><span class="strategy-score">'+esc(x.status)+'</span>'+(x.direction?'<span class="strategy-side '+(x.direction==='bullish'?'buy':'sell')+'">'+(x.direction==='bullish'?'BUY':'SELL')+'</span>':'')+(x.score!==null?'<span class="strategy-score">'+x.score+' pts</span>':'')+'</div>').join('');
      const harmonic=report.harmonic?.best;
      const harmonicPanel=harmonic?'<div class="strategy-wave-context"><h4>Harmonic pattern detail</h4><p><b>Pattern:</b> '+esc(harmonic.pattern)+' · '+esc(harmonic.direction.toUpperCase())+' · Rule-fit '+harmonic.score+'/100</p><p><b>Ratios:</b> B/XA '+(harmonic.ratios.bOfXA*100).toFixed(1)+'% · C/AB '+(harmonic.ratios.cOfAB*100).toFixed(1)+'% · D/XA '+(harmonic.ratios.dOfXA*100).toFixed(1)+'% · CD/BC '+harmonic.ratios.cdOfBC.toFixed(2)+'x</p><p><b>PRZ / D:</b> '+fmtPrice(harmonic.potentialReversalZone.price)+' · <b>Entry:</b> '+fmtPrice(harmonic.entry)+' · <b>Stop:</b> '+fmtPrice(harmonic.stop)+'</p><p><b>Targets:</b> '+fmtPrice(harmonic.targets.target1)+' / '+fmtPrice(harmonic.targets.target2)+' / '+fmtPrice(harmonic.targets.target3)+'</p><p>'+esc(harmonic.note)+'</p></div>':'<div class="strategy-wave-context"><h4>Harmonic pattern detail</h4><p>No completed XABCD pattern passed ratio and reversal confirmation checks.</p></div>';
      const smc=report.smc;
      const smcPanel=smc?'<div class="strategy-wave-context"><h4>Smart Money Concepts detail</h4><p><b>Structure:</b> '+esc(smc.structure)+' · <b>BOS:</b> '+esc(smc.bos||'None')+' · <b>CHoCH:</b> '+esc(smc.choch||'None')+'</p><p><b>Location:</b> '+esc(smc.zone)+' · <b>FVG:</b> '+(smc.fvg?esc(smc.fvg.direction)+' ('+fmtPrice(smc.fvg.low)+'–'+fmtPrice(smc.fvg.high)+')':'None')+' · <b>Order block:</b> '+(smc.orderBlock?esc(smc.orderBlock.direction)+' ('+fmtPrice(smc.orderBlock.low)+'–'+fmtPrice(smc.orderBlock.high)+')':'None')+'</p><p><b>Liquidity:</b> '+(smc.liquidity?.sweptSellSide&&smc.liquidity?.sweptBuySide?'Sell-side and buy-side swept':smc.liquidity?.sweptSellSide?'Sell-side swept':smc.liquidity?.sweptBuySide?'Buy-side swept':'No confirmed sweep')+'</p><p><b>Observations:</b> '+(smc.signals?.length?smc.signals.map(x=>esc(x.detail)).join(' '):'No BOS, CHoCH, sweep, FVG or order-block observation qualified.')+'</p><p><b>SMC selector candidate:</b> '+(smc.candidate?esc(smc.candidate.direction.toUpperCase())+' · '+smc.candidate.score+' pts':'None; SMC filters were not all satisfied.')+'</p></div>':'<div class="empty-state">SMC engine unavailable.</div>';
      const levels=selected?'<div class="strategy-levels"><div><small>ENTRY REFERENCE</small><b>'+fmtPrice(s.entry)+'</b></div><div><small>STOP LOSS</small><b>'+fmtPrice(s.stop)+'</b></div><div><small>TARGET 1</small><b>'+fmtPrice(s.target1)+'</b></div><div><small>TARGET 2</small><b>'+fmtPrice(s.target2)+'</b></div><div><small>TARGET 3</small><b>'+fmtPrice(s.target3)+'</b></div></div>':'';
      results.className='strategy-output';
      const wd=report.waveDiagnostics;
      const wavePanel=wd?'<div class="strategy-wave-context" style="margin:12px 0;padding:12px;border:1px solid #2b3b55;border-radius:9px;background:#0c1524"><h4>Elliott Wave + Fibonacci diagnostics</h4><p><b>Impulse:</b> '+esc(wd.direction)+' · Grade '+esc(wd.grade||'—')+' · Quality '+fmt(wd.qualityScore)+'</p><p><b>Higher timeframe:</b> '+(wd.higherTimeframe?esc(wd.higherTimeframe.trend)+(wd.higherTimeframe.aligned?' · aligned':wd.higherTimeframe.conflict?' · conflicting':' · mixed'):'Unavailable')+'</p><p><b>ABC:</b> '+(wd.correction?esc(wd.correction.status)+' · '+esc(wd.correction.pattern||'not classified'):'No confirmed correction')+'</p><p>'+esc(wd.correction?.note||'Correction diagnostics are not available for this scan.')+'</p></div>':'';
      results.innerHTML='<div class="strategy-summary"><div><small>MARKET REGIME</small><b>'+esc(report.regime)+'</b></div><div><small>ADX</small><b>'+fmt(report.adx)+'</b></div><div><small>RSI 14</small><b>'+fmt(report.rsi)+'</b></div><div><small>ATR / PRICE</small><b>'+fmt(report.atrPercent)+'%</b></div><div><small>VOLUME / AVG</small><b>'+fmt(report.volumeRatio)+'x</b></div><div><small>STRATEGY SETUPS</small><b>'+report.counts.total+'</b></div></div>'+
        '<div class="strategy-decision '+decisionClass+'"><div><small>INTELLIGENT SELECTOR</small><h3>'+esc(s.decision)+' · '+(selected?esc(selected.label):'NO TRADE')+'</h3><p>'+esc(s.reason)+'</p></div><span>'+s.agreement+' aligned</span></div>'+levels+wavePanel+
        '<h4>Triggered setups</h4><div class="strategy-list">'+rows+'</div>'+
        '<h4>All strategy checks</h4><div class="strategy-list">'+diagnosticRows+'</div>'+harmonicPanel+smcPanel+
        '<p class="strategy-disclaimer">Closed candles only · '+bars.length+' candles · '+esc(symbol)+' · '+esc(interval)+' · '+(market==='futures'?'Binance USDⓈ-M Futures':'Binance Spot')+'. Scores are rule weights, not probabilities. Fees, slippage, funding and execution are not simulated in this live scan. No exchange orders are placed.</p>';
      window.WavePilotStrategies.lastReport={report,market,symbol,interval,scannedAt:Date.now()};
      window.dispatchEvent(new CustomEvent('wavepilot:strategy-report',{detail:window.WavePilotStrategies.lastReport}));
      status.textContent='Scan complete · closed candles only · last closed candle '+new Date(report.lastCandleTime).toLocaleString()+'.';
    }catch(error){status.textContent='Strategy scan failed: '+error.message;results.className='empty-state';results.textContent='No strategy decision generated. Correct the data issue and scan again.';}
    finally{button.disabled=false;button.textContent='Run Intelligent Strategy Scan';}
  });
};
if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',initStrategyScanUI,{once:true});
}else{
  initStrategyScanUI();
}
