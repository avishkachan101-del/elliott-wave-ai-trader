// WavePilot Backtest Diagnostics v2 — deployment marker 2026-12-21
(() => {
  const $ = id => document.getElementById(id);
  const fmt = n => Number(n).toLocaleString('en-US',{maximumFractionDigits:4});
  const intervals = ['1m','3m','5m','15m','30m','1h','2h','4h','6h','8h','12h','1d','3d','1w','1M'];
  const state = { running:false };
  function setStatus(message, kind='') {
    const el=$('backtest-status'); if(!el)return;
    el.className='scan-status'+(kind?' '+kind:''); el.textContent=message;
  }
  function endpoint(market,symbol,interval,limit) {
    const base=market==='futures'?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
    return base+'?symbol='+encodeURIComponent(symbol.toUpperCase())+'&interval='+encodeURIComponent(interval)+'&limit='+limit;
  }
  async function loadCandles(market,symbol,interval,limit) {
    const response=await fetch(endpoint(market,symbol,interval,limit));
    if(!response.ok)throw new Error('Binance market-data request failed (HTTP '+response.status+'). Check symbol, market and timeframe.');
    const rows=await response.json();
    if(!Array.isArray(rows))throw new Error('Invalid historical candle response.');
    const closed=rows.filter(r=>Number(r[6])<Date.now());
    if(closed.length<100)throw new Error('At least 100 completed historical candles are required.');
    return closed.map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}));
  }
  function makePlan(bars,candidate) {
    const shared=window.WavePilotEngine.buildTradePlan(bars,candidate);
    if(!shared||!shared.valid)return null;
    return {direction:shared.direction,stop:shared.stop,risk:shared.riskDistance};
  }
  // Entry context uses only candles available at the signal candle (before next-candle entry).
  function entryContext(bars,endIndex,candidate) {
    const closes=bars.slice(0,endIndex+1).map(b=>b.close);
    const average=n=>closes.length>=n?closes.slice(-n).reduce((s,v)=>s+v,0)/n:null;
    const sma20=average(20),sma50=average(50);
    const trend=sma20===null||sma50===null||sma20===sma50?'neutral':sma20>sma50?'bullish':'bearish';
    let gains=0,losses=0;
    const period=14;
    if(closes.length>period){
      for(let k=closes.length-period;k<closes.length;k++){
        const change=closes[k]-closes[k-1];
        if(change>0)gains+=change;else losses-=change;
      }
    }
    const rsi=closes.length>period?(losses===0?100:100-(100/(1+(gains/period)/(losses/period)))):null;
    const direction=candidate.direction;
    const trendAlignment=trend==='neutral'?'Neutral':trend===direction?'Aligned':'Countertrend';
    const momentum=rsi===null?'Unavailable':rsi>=55?'Bullish':rsi<=45?'Bearish':'Neutral';
    const momentumAlignment=momentum==='Unavailable'||momentum==='Neutral'?'Neutral':momentum.toLowerCase()===direction?'Aligned':'Countertrend';
    const pivotIndex=candidate.points?.[5]?.index;
    const wave5Age=Number.isInteger(pivotIndex)?Math.max(0,endIndex-pivotIndex):null;
    return {trend,trendAlignment,rsi,momentum,momentumAlignment,wave5Age};
  }
  function simulate(bars,feePercent) {
    const trades=[]; let i=100;
    while(i<bars.length-2) {
      let analysis;
      try { analysis=window.WavePilotEngine.analyze(bars.slice(0,i+1)); } catch(e) { i++; continue; }
      const candidate=analysis.candidate;
      if(!candidate){i++;continue;}
      const plan=makePlan(bars.slice(0,i+1),candidate);
      if(!plan){i++;continue;}
      const entryBar=bars[i+1],entry=entryBar.open;
      const bullish=plan.direction==='bullish';
      if((bullish&&entry<=plan.stop)||(!bullish&&entry>=plan.stop)){i++;continue;}
      const risk=Math.abs(entry-plan.stop);
      if(!(risk>0)){i++;continue;}
      const sign=bullish?1:-1;
      const targets=[1,2,3].map(r=>entry+sign*risk*r);
      let exit=null,exitIndex=-1,result='open',tp1Touched=false,tp2Touched=false;
      let maxFavorable=0,maxAdverse=0;
      for(let j=i+1;j<bars.length;j++){
        const b=bars[j];
        const favorable=bullish?b.high-entry:entry-b.low;
        const adverse=bullish?entry-b.low:b.high-entry;
        maxFavorable=Math.max(maxFavorable,favorable);
        maxAdverse=Math.max(maxAdverse,adverse);
        if(bullish?(b.high>=targets[0]):(b.low<=targets[0]))tp1Touched=true;
        if(bullish?(b.high>=targets[1]):(b.low<=targets[1]))tp2Touched=true;
        const hitStop=bullish?b.low<=plan.stop:b.high>=plan.stop;
        const hitTarget=bullish?b.high>=targets[2]:b.low<=targets[2];
        // Conservative same-candle rule: if SL and TP3 are both touched, count SL first.
        if(hitStop){exit=plan.stop;exitIndex=j;result='sl';break;}
        if(hitTarget){exit=targets[2];exitIndex=j;result='tp3';break;}
      }
      if(exit===null){break;}
      const grossR=(bullish?exit-entry:entry-exit)/risk;
      const feeCostR=((entry+exit)*(feePercent/100))/risk;
      const context=entryContext(bars,i,candidate);
      trades.push({
        direction:plan.direction,grade:candidate.fibQuality?.grade||'Unknown',entryContext:context,
        entry,stop:plan.stop,target:targets[2],tp1:targets[0],tp2:targets[1],
        exit,result,grossR,netR:grossR-feeCostR,feeCostR,
        noFeeR:grossR,entryTime:entryBar.time,exitTime:bars[exitIndex].time,
        tp1Touched,tp2Touched,mfeR:maxFavorable/risk,maeR:maxAdverse/risk
      });
      i=exitIndex+1;
    }
    return trades;
  }
  function renderDiagnostics(trades) {
    const groups=[
      ['BUY / LONG',trades.filter(t=>t.direction==='bullish')],
      ['SELL / SHORT',trades.filter(t=>t.direction==='bearish')],
      ['Grade A',trades.filter(t=>t.grade==='A')],
      ['Grade B',trades.filter(t=>t.grade==='B')]
    ];
    const stats=list=>{
      const wins=list.filter(t=>t.result==='tp3').length;
      return {n:list.length,win:list.length?((wins/list.length)*100).toFixed(1)+'%':'—',
        net:list.length?list.reduce((s,t)=>s+t.netR,0).toFixed(2)+'R':'—',
        avg:list.length?(list.reduce((s,t)=>s+t.netR,0)/list.length).toFixed(2)+'R':'—'};
    };
    const summary=groups.map(([name,list])=>{
      const s=stats(list);
      return '<tr><td>'+name+'</td><td>'+s.n+'</td><td>'+s.win+'</td><td>'+s.net+'</td><td>'+s.avg+'</td></tr>';
    }).join('');
    const tp1=trades.filter(t=>t.tp1Touched).length,tp2=trades.filter(t=>t.tp2Touched).length;
    const avgMfe=trades.length?trades.reduce((s,t)=>s+t.mfeR,0)/trades.length:0;
    const avgMae=trades.length?trades.reduce((s,t)=>s+t.maeR,0)/trades.length:0;
    const noFee=trades.reduce((s,t)=>s+t.noFeeR,0),fees=trades.reduce((s,t)=>s+t.feeCostR,0);
    const qualityGroups=[
      ['Trend aligned',trades.filter(t=>t.entryContext?.trendAlignment==='Aligned')],
      ['Trend countertrend',trades.filter(t=>t.entryContext?.trendAlignment==='Countertrend')],
      ['Trend neutral',trades.filter(t=>t.entryContext?.trendAlignment==='Neutral')],
      ['Momentum aligned',trades.filter(t=>t.entryContext?.momentumAlignment==='Aligned')],
      ['Momentum countertrend',trades.filter(t=>t.entryContext?.momentumAlignment==='Countertrend')],
      ['Momentum neutral',trades.filter(t=>t.entryContext?.momentumAlignment==='Neutral')]
    ];
    const qualityRows=qualityGroups.map(([name,list])=>{
      const s=stats(list);
      return '<tr><td>'+name+'</td><td>'+s.n+'</td><td>'+s.win+'</td><td>'+s.net+'</td><td>'+s.avg+'</td></tr>';
    }).join('');
    const rsiValues=trades.map(t=>t.entryContext?.rsi).filter(Number.isFinite);
    const ageValues=trades.map(t=>t.entryContext?.wave5Age).filter(Number.isFinite);
    const avgRsi=rsiValues.length?(rsiValues.reduce((a,b)=>a+b,0)/rsiValues.length).toFixed(1):'—';
    const avgAge=ageValues.length?(ageValues.reduce((a,b)=>a+b,0)/ageValues.length).toFixed(1):'—';
    const el=$('backtest-diagnostics'); if(!el)return;
    el.innerHTML='<h3>Backtest Diagnostics</h3>'+
      '<p class="backtest-summary">These are path diagnostics for the simulated trades. TP1/TP2 indicate whether price touched those levels at any point before the trade closed; they are not partial exits.</p>'+
      '<div class="metric-grid backtest-metrics">'+
      '<div class="metric"><span>Trades that touched TP1</span><strong>'+tp1+'/'+trades.length+'</strong></div>'+
      '<div class="metric"><span>Trades that touched TP2</span><strong>'+tp2+'/'+trades.length+'</strong></div>'+
      '<div class="metric"><span>Average MFE</span><strong>'+avgMfe.toFixed(2)+'R</strong></div>'+
      '<div class="metric"><span>Average MAE</span><strong>'+avgMae.toFixed(2)+'R</strong></div>'+
      '<div class="metric"><span>Result before fees</span><strong>'+noFee.toFixed(2)+'R</strong></div>'+
      '<div class="metric"><span>Estimated fees</span><strong>'+fees.toFixed(2)+'R</strong></div></div>'+
      '<h4>Direction and grade breakdown</h4><div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>Group</th><th>Trades</th><th>Win rate</th><th>Net result</th><th>Average</th></tr></thead><tbody>'+summary+'</tbody></table></div>'+
      '<p class="backtest-summary">MFE = maximum favourable movement; MAE = maximum adverse movement, both measured in initial-risk units (R). A TP touch does not mean the strategy would have exited profitably because this backtest currently exits only at TP3 or SL. Small samples are not statistically reliable.</p>'+
      '<h4>Entry Quality Diagnostics</h4>'+
      '<p class="backtest-summary">Trend uses SMA20 versus SMA50 and RSI uses the 14-candle change at the signal candle, before the simulated next-candle entry. Wave 5 age counts candles since the final pivot. These are descriptive filters to investigate, not proven predictors.</p>'+
      '<div class="metric-grid backtest-metrics"><div class="metric"><span>Average RSI at signal</span><strong>'+avgRsi+'</strong></div><div class="metric"><span>Average Wave 5 pivot age</span><strong>'+avgAge+' candles</strong></div></div>'+
      '<h4>Performance by entry context</h4><div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>Entry context</th><th>Trades</th><th>Win rate</th><th>Net result</th><th>Average</th></tr></thead><tbody>'+qualityRows+'</tbody></table></div>'+
      '<p class="backtest-summary">Trend aligned means SMA20 agrees with the signal direction; momentum aligned means RSI is above 55 for bullish or below 45 for bearish. Neutral and countertrend groups are shown separately. Small samples cannot establish an edge.</p>';
  }
  function render(trades,bars,feePercent) {
    const wins=trades.filter(t=>t.result==='tp3').length;
    const net=trades.reduce((s,t)=>s+t.netR,0),gross=trades.reduce((s,t)=>s+t.grossR,0);
    let equity=0,peak=0,maxDD=0;
    for(const t of trades){equity+=t.netR;peak=Math.max(peak,equity);maxDD=Math.max(maxDD,peak-equity);}
    const winRate=trades.length?wins/trades.length*100:0,avg=trades.length?net/trades.length:0;
    $('backtest-metrics').innerHTML=[
      ['Closed trades',trades.length],['Win rate',trades.length?winRate.toFixed(1)+'%':'—'],
      ['Net result',net.toFixed(2)+'R'],['Max drawdown',maxDD.toFixed(2)+'R'],
      ['Gross result',gross.toFixed(2)+'R'],['Average / trade',avg.toFixed(2)+'R']
    ].map(([label,value])=>'<div class="metric"><span>'+label+'</span><strong>'+value+'</strong></div>').join('');
    const rows=trades.slice().reverse().map(t=>'<tr><td>'+new Date(t.entryTime).toLocaleString()+'</td><td>'+t.direction.toUpperCase()+'</td><td>'+t.grade+'</td><td>'+fmt(t.entry)+'</td><td>'+fmt(t.exit)+'</td><td class="'+(t.netR>=0?'positive':'negative')+'">'+t.netR.toFixed(2)+'R</td><td>'+((t.entryContext?.trend||'—').toUpperCase())+'</td><td>'+(t.entryContext?.rsi===null||t.entryContext?.rsi===undefined?'—':t.entryContext.rsi.toFixed(1))+'</td><td>'+(t.entryContext?.wave5Age??'—')+'</td><td>'+(t.tp1Touched?'Yes':'No')+'</td><td>'+(t.tp2Touched?'Yes':'No')+'</td><td>'+t.result.toUpperCase()+'</td></tr>').join('');
    $('backtest-results').innerHTML=trades.length?'<div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>Entry time</th><th>Side</th><th>Grade</th><th>Entry</th><th>Exit</th><th>Net R</th><th>Trend</th><th>RSI</th><th>Wave 5 age</th><th>TP1 touched</th><th>TP2 touched</th><th>Outcome</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-state">No completed trades found in this sample. Try a different timeframe or symbol.</div>';
    $('backtest-summary').textContent='Sample: '+bars.length+' Binance candles · Grade A/B filter ON · Grade C blocked · '+feePercent.toFixed(3)+'% estimated fee per side · TP3-only exits · SL takes priority when both levels occur in one candle. Open positions at the end of the sample are excluded.';
    renderDiagnostics(trades);
  }
  async function run() {
    if(state.running)return;
    const button=$('backtest-run'),market=$('backtest-market').value,symbol=$('backtest-symbol').value.trim().toUpperCase(),interval=$('backtest-timeframe').value,limit=Number($('backtest-candles').value),fee=Number($('backtest-fee').value);
    if(!/^[A-Z0-9]{5,20}$/.test(symbol)){setStatus('Enter a valid exchange symbol such as BTCUSDT.','error');return;}
    if(!Number.isFinite(fee)||fee<0||fee>1){setStatus('Fee must be between 0 and 1 percent per side.','error');return;}
    state.running=true;button.disabled=true;button.textContent='Backtesting…';$('backtest-metrics').innerHTML='';$('backtest-results').innerHTML='';
    try {
      setStatus('Downloading '+limit+' historical '+symbol+' candles from Binance…');
      const bars=await loadCandles(market,symbol,interval,limit);
      setStatus('Testing confirmed historical wave structures and simulating entries…');
      const trades=simulate(bars,fee);
      render(trades,bars,fee);
      setStatus('Backtest complete. '+trades.length+' completed trades were found. These are historical simulations, not predictions.','success');
    } catch(error) { setStatus(error.message||'Backtest failed.','error'); }
    finally {state.running=false;button.disabled=false;button.textContent='Run historical backtest';}
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const select=$('backtest-timeframe');
    if(select)select.innerHTML=intervals.map(x=>'<option '+(x==='1h'?'selected':'')+'>'+x+'</option>').join('');
    $('backtest-run')?.addEventListener('click',run);
  });
})();