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
    if(!Array.isArray(rows)||rows.length<100)throw new Error('Not enough historical candles returned. Choose another symbol or timeframe.');
    return rows.map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}));
  }
  function makePlan(bars,candidate) {
    const grade=candidate.fibQuality?.grade||'C';
    // Match the live Signal Filter: backtest only Grade A/B candidates.
    if(!['A','B'].includes(grade))return null;
    const bullish=candidate.direction==='bullish', entry=bars[bars.length-1].close;
    const recent=bars.slice(-15); let tr=0;
    for(let i=1;i<recent.length;i++){
      const b=recent[i],prev=recent[i-1].close;
      tr+=Math.max(b.high-b.low,Math.abs(b.high-prev),Math.abs(b.low-prev));
    }
    const atr=tr/Math.max(1,recent.length-1),wave5=candidate.points[5].price;
    if((bullish&&entry<=wave5)||(!bullish&&entry>=wave5))return null;
    const buffer=Math.max(atr*.5,entry*.001),stop=bullish?wave5-buffer:wave5+buffer;
    const risk=Math.abs(entry-stop);
    if(!(risk>0&&Number.isFinite(risk)))return null;
    return {direction:candidate.direction,stop,risk};
  }
  function simulate(bars,feePercent) {
    const trades=[]; let i=80;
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
      const target=entry+(bullish?1:-1)*risk*3;
      let exit=null,exitIndex=-1,result='open';
      for(let j=i+1;j<bars.length;j++){
        const b=bars[j],hitStop=bullish?b.low<=plan.stop:b.high>=plan.stop;
        const hitTarget=bullish?b.high>=target:b.low<=target;
        // Conservative same-candle rule: if SL and TP are both touched, count SL first.
        if(hitStop){exit=plan.stop;exitIndex=j;result='sl';break;}
        if(hitTarget){exit=target;exitIndex=j;result='tp3';break;}
      }
      if(exit===null){break;}
      const grossR=(bullish?exit-entry:entry-exit)/risk;
      const feeCostR=((entry+exit)*(feePercent/100))/risk;
      trades.push({direction:plan.direction,entry,stop:plan.stop,target,exit,result,grossR,netR:grossR-feeCostR,entryTime:entryBar.time,exitTime:bars[exitIndex].time});
      i=exitIndex+1;
    }
    return trades;
  }
  function render(trades,bars,feePercent) {
    const wins=trades.filter(t=>t.result==='tp3').length,losses=trades.length-wins;
    const net=trades.reduce((s,t)=>s+t.netR,0),gross=trades.reduce((s,t)=>s+t.grossR,0);
    let equity=0,peak=0,maxDD=0;
    for(const t of trades){equity+=t.netR;peak=Math.max(peak,equity);maxDD=Math.max(maxDD,peak-equity);}
    const winRate=trades.length?wins/trades.length*100:0,avg=trades.length?net/trades.length:0;
    $('backtest-metrics').innerHTML=[
      ['Closed trades',trades.length],['Win rate',trades.length?winRate.toFixed(1)+'%':'—'],
      ['Net result',net.toFixed(2)+'R'],['Max drawdown',maxDD.toFixed(2)+'R'],
      ['Gross result',gross.toFixed(2)+'R'],['Average / trade',avg.toFixed(2)+'R']
    ].map(([label,value])=>'<div class="metric"><span>'+label+'</span><strong>'+value+'</strong></div>').join('');
    const rows=trades.slice().reverse().map(t=>'<tr><td>'+new Date(t.entryTime).toLocaleString()+'</td><td>'+t.direction.toUpperCase()+'</td><td>'+fmt(t.entry)+'</td><td>'+fmt(t.exit)+'</td><td class="'+(t.netR>=0?'positive':'negative')+'">'+t.netR.toFixed(2)+'R</td><td>'+t.result.toUpperCase()+'</td></tr>').join('');
    $('backtest-results').innerHTML=trades.length?'<div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>Entry time</th><th>Side</th><th>Entry</th><th>Exit</th><th>Net R</th><th>Outcome</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-state">No completed trades found in this sample. Try a different timeframe or symbol.</div>';
    $('backtest-summary').textContent='Sample: '+bars.length+' Binance candles · Grade A/B filter ON · Grade C blocked · '+feePercent.toFixed(3)+'% estimated fee per side · TP3-only exits · SL takes priority when both levels occur in one candle. Open positions at the end of the sample are excluded.';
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