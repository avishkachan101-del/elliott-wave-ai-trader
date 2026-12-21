(() => {
  const $ = id => document.getElementById(id);
  const state = { running:false };
  const fmt = n => Number(n).toLocaleString('en-US');
  function status(message,kind='') {
    const el=$('wave-validation-status');
    if(el){el.className='scan-status'+(kind?' '+kind:'');el.textContent=message;}
  }
  function endpoint(market,symbol,interval,limit) {
    const base=market==='futures'?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
    return base+'?symbol='+encodeURIComponent(symbol)+'&interval='+encodeURIComponent(interval)+'&limit='+limit;
  }
  async function loadCandles(market,symbol,interval,limit) {
    const response=await fetch(endpoint(market,symbol,interval,limit));
    if(!response.ok)throw new Error('Binance candle request failed (HTTP '+response.status+').');
    const rows=await response.json();
    if(!Array.isArray(rows)||rows.length<100)throw new Error('At least 100 historical candles are required.');
    return rows.map(r=>({time:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}));
  }
  function metric(label,value,detail='') {
    return '<div class="metric"><span>'+label+'</span><strong>'+value+'</strong>'+(detail?'<small>'+detail+'</small>':'')+'</div>';
  }
  function runValidation(bars) {
    const report={snapshots:0,noCount:0,bullish:0,bearish:0,gradeA:0,gradeB:0,gradeC:0,abcCandidate:0,abcForming:0,abcNotFound:0,lastTime:null};
    // Each snapshot uses only candles available at that historical point. Step 5 limits duplicate observations.
    for(let end=80;end<=bars.length;end+=5) {
      const windowBars=bars.slice(0,end);
      const result=window.WavePilotEngine.analyze(windowBars);
      report.snapshots++;
      report.lastTime=windowBars[windowBars.length-1].time;
      const candidate=result.candidate;
      if(!candidate){report.noCount++;continue;}
      if(candidate.direction==='bullish')report.bullish++;
      else if(candidate.direction==='bearish')report.bearish++;
      const grade=candidate.fibQuality?.grade||'C';
      if(grade==='A')report.gradeA++;else if(grade==='B')report.gradeB++;else report.gradeC++;
      const abc=result.correction?.status||'not-found';
      if(abc==='candidate')report.abcCandidate++;
      else if(abc==='forming')report.abcForming++;
      else report.abcNotFound++;
    }
    return report;
  }
  function render(report,bars,market,symbol,interval) {
    const found=report.bullish+report.bearish;
    const pct=report.snapshots?found/report.snapshots*100:0;
    $('wave-validation-metrics').innerHTML=[
      metric('Historical scan snapshots',report.snapshots),
      metric('Snapshots with a wave count',found,pct.toFixed(1)+'% of snapshots'),
      metric('No valid count',report.noCount),
      metric('Bullish candidates',report.bullish),
      metric('Bearish candidates',report.bearish),
      metric('Fibonacci Grade A',report.gradeA),
      metric('Fibonacci Grade B',report.gradeB),
      metric('Fibonacci Grade C',report.gradeC),
      metric('ABC candidates',report.abcCandidate),
      metric('ABC forming',report.abcForming),
      metric('ABC not found',report.abcNotFound)
    ].join('');
    $('wave-validation-summary').textContent='Sample: '+bars.length+' '+market+' candles · '+symbol+' · '+interval+' · one scan snapshot every 5 candles after the first 80. Each snapshot is evaluated using only candles available up to that point; later candles are not used to confirm earlier pivots.';
    $('wave-validation-results').innerHTML='<div class="notice"><b>How to interpret:</b> These numbers measure how often the current rule engine finds structurally eligible patterns in rolling historical snapshots. The same evolving pattern can appear in multiple snapshots, so counts are observations, not unique trades. Grade A/B/C are Fibonacci preference grades, not probabilities. This report does not establish predictive accuracy or profitability.</div>';
  }
  async function run() {
    if(state.running)return;
    const button=$('wave-validation-run');
    const market=$('backtest-market')?.value||'spot';
    const symbol=($('backtest-symbol')?.value||'BTCUSDT').trim().toUpperCase();
    const interval=$('backtest-timeframe')?.value||'1h';
    const limit=Number($('backtest-candles')?.value||1000);
    if(!/^[A-Z0-9]{5,20}$/.test(symbol)){status('Enter a valid symbol in Backtest settings, such as BTCUSDT.','error');return;}
    state.running=true;button.disabled=true;button.textContent='Validating…';
    $('wave-validation-metrics').innerHTML='';
    $('wave-validation-results').textContent='';
    try {
      status('Downloading historical '+symbol+' candles from Binance…');
      const bars=await loadCandles(market,symbol,interval,limit);
      status('Checking rolling historical snapshots without future candles…');
      const report=runValidation(bars);
      render(report,bars,market,symbol,interval);
      status('Validation scan complete. '+report.snapshots+' historical snapshots checked.','success');
    } catch(error) {status(error.message||'Historical validation failed.','error');}
    finally {state.running=false;button.disabled=false;button.textContent='Run historical wave validation';}
  }
  document.addEventListener('DOMContentLoaded',()=>{
    $('wave-validation-run')?.addEventListener('click',run);
  });
})();