(() => {
  const $ = id => document.getElementById(id);
  const state = { running:false };
  const fmt = n => Number(n).toLocaleString('en-US');
  function status(message,kind='') {
    const el=$('wave-validation-status');
    if(el){el.className='scan-status'+(kind?' '+kind:'');el.textContent=message;}
  }
  async function loadCandles(market,symbol,interval,limit) {
    if(!window.WavePilotHistoricalData?.loadClosedCandles)throw new Error('Historical data loader is unavailable. Refresh the application and try again.');
    return window.WavePilotHistoricalData.loadClosedCandles(market,symbol,interval,limit,{
      onProgress:progress=>status('Downloaded '+progress.loaded.toLocaleString('en-US')+' / '+progress.requested.toLocaleString('en-US')+' closed candles from Binance…')
    });
  }
  function metric(label,value,detail='') {
    return '<div class="metric"><span>'+label+'</span><strong>'+value+'</strong>'+(detail?'<small>'+detail+'</small>':'')+'</div>';
  }
  function runValidation(bars) {
    const report={snapshots:0,noCount:0,bullish:0,bearish:0,gradeA:0,gradeB:0,gradeC:0,abcCandidate:0,abcForming:0,abcNotFound:0,lastTime:null,diagnostics:{sequences:0,bullishSequences:0,bearishSequences:0,fullyValid:0,gradeA:0,gradeB:0,gradeC:0,uniqueSequences:0,crossDepthDuplicateOccurrences:0,uniqueFullyValid:0,uniqueGradeA:0,uniqueGradeB:0,uniqueGradeC:0,ruleChecks:{wave2WithinStart:{passed:0,failed:0},wave3NotShortest:{passed:0,failed:0},noWave4Overlap:{passed:0,failed:0},wave5ExtendsWave3:{passed:0,failed:0}},directionRuleChecks:{bullish:{wave2WithinStart:{passed:0,failed:0},wave3NotShortest:{passed:0,failed:0},noWave4Overlap:{passed:0,failed:0},wave5ExtendsWave3:{passed:0,failed:0}},bearish:{wave2WithinStart:{passed:0,failed:0},wave3NotShortest:{passed:0,failed:0},noWave4Overlap:{passed:0,failed:0},wave5ExtendsWave3:{passed:0,failed:0}}},wave4Isolated:{bullish:{passed:0,failed:0},bearish:{passed:0,failed:0}},wave4Overlap:{bullish:{count:0,sumPct:0,maxPct:0,examples:[]},bearish:{count:0,sumPct:0,maxPct:0,examples:[]}}}};
    // Each snapshot uses only candles available at that historical point. Step 5 limits duplicate observations.
    for(let end=100;end<=bars.length;end+=5) {
      const windowBars=bars.slice(0,end);
      const result=window.WavePilotEngine.analyze(windowBars);
      report.snapshots++;
      report.lastTime=windowBars[windowBars.length-1].time;
      const d=result.diagnostics;
      if(d){
        const total=report.diagnostics;
        ['sequences','bullishSequences','bearishSequences','fullyValid','gradeA','gradeB','gradeC','uniqueSequences','crossDepthDuplicateOccurrences','uniqueFullyValid','uniqueGradeA','uniqueGradeB','uniqueGradeC'].forEach(key=>total[key]+=d[key]||0);
        Object.keys(total.ruleChecks).forEach(key=>{total.ruleChecks[key].passed+=d.ruleChecks[key].passed;total.ruleChecks[key].failed+=d.ruleChecks[key].failed;});
        ['bullish','bearish'].forEach(side=>Object.keys(total.directionRuleChecks[side]).forEach(key=>{const src=d.directionRuleChecks?.[side]?.[key];if(src){total.directionRuleChecks[side][key].passed+=src.passed;total.directionRuleChecks[side][key].failed+=src.failed;}}));
        ['bullish','bearish'].forEach(side=>{const src=d.wave4Isolated?.[side],dst=total.wave4Isolated[side];if(src){dst.passed+=src.passed;dst.failed+=src.failed;}});
        ['bullish','bearish'].forEach(side=>{const src=d.wave4Overlap?.[side],dst=total.wave4Overlap[side];if(src){dst.count+=src.count;dst.sumPct+=src.sumPct;dst.maxPct=Math.max(dst.maxPct,src.maxPct);src.examples.forEach(ex=>{const key=ex.pivotIndices.join('-');if(!dst.examples.some(x=>x.pivotIndices.join('-')===key)){dst.examples.push(ex);dst.examples.sort((a,b)=>b.overlapPct-a.overlapPct);dst.examples=dst.examples.slice(0,3);}});}});
      }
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
    $('wave-validation-summary').textContent='Sample: '+bars.length+' '+market+' candles · '+symbol+' · '+interval+' · one scan snapshot every 5 candles after the first 100. Each snapshot is evaluated using only candles available up to that point; later candles are not used to confirm earlier pivots.';
    const d=report.diagnostics;
    const labels={wave2WithinStart:'Wave 2 stays within Wave 1 origin',wave3NotShortest:'Wave 3 is not the shortest impulse wave',noWave4Overlap:'Wave 4 does not overlap Wave 1 territory',wave5ExtendsWave3:'Wave 5 extends beyond Wave 3'};
    const rows=Object.entries(d.ruleChecks).map(([key,val])=>{const total=val.passed+val.failed;return '<tr><td>'+labels[key]+'</td><td>'+fmt(val.passed)+'</td><td>'+fmt(val.failed)+'</td><td>'+(total?(val.passed/total*100).toFixed(1)+'%':'—')+'</td></tr>';}).join('');
    const isolatedRows=['bullish','bearish'].map(side=>{
      const x=d.wave4Isolated[side],total=x.passed+x.failed;
      const title=side==='bullish'?'Bullish':'Bearish';
      return '<div class="metric-grid backtest-metrics">'+
        metric(title+' · Wave 4 eligible checks',fmt(total))+
        metric(title+' · Wave 4 passed',fmt(x.passed))+
        metric(title+' · Wave 4 failed',fmt(x.failed))+
        metric(title+' · isolated pass rate',total?(x.passed/total*100).toFixed(1)+'%':'—')+
      '</div>';
    }).join('');
    const overlapSections=['bullish','bearish'].map(side=>{
      const x=d.wave4Overlap[side],avg=x.count?x.sumPct/x.count:0;
      const title=side==='bullish'?'Bullish':'Bearish';
      const samples=x.examples.length?x.examples.map((ex,i)=>
        '<tr><td>'+(i+1)+'</td><td>'+ex.direction.toUpperCase()+' · depth '+ex.depth+'<br>'+ex.pivotIndices.map(fmt).join(' → ')+'<br>'+ex.pivotTypes.join(' → ')+'</td>'+
        '<td>'+ex.pivotPrices.map((price,j)=>'P'+j+' '+Number(price).toLocaleString('en-US',{maximumFractionDigits:6})).join('<br>')+'</td>'+
        '<td>'+['w1','w2','w3','w4','w5'].map(key=>key.toUpperCase()+' '+Number(ex.waveLengths[key]).toLocaleString('en-US',{maximumFractionDigits:6})).join('<br>')+'</td>'+
        '<td>'+Number(ex.wave1End).toLocaleString('en-US',{maximumFractionDigits:6})+'</td>'+
        '<td>'+Number(ex.wave2PathExtreme).toLocaleString('en-US',{maximumFractionDigits:6})+'</td>'+
        '<td>'+Number(ex.wave4PivotPrice).toLocaleString('en-US',{maximumFractionDigits:6})+'</td>'+
        '<td>'+Number(ex.wave4ExtremePrice).toLocaleString('en-US',{maximumFractionDigits:6})+'</td>'+
        '<td>'+ex.wave4PathStartIndex+' → '+ex.wave4PathEndIndex+' ('+ex.wave4CheckedCandles+' candles)</td>'+
        '<td>'+Number(ex.overlapAmount).toLocaleString('en-US',{maximumFractionDigits:6})+'</td>'+
        '<td>'+ex.overlapPct.toFixed(3)+'%</td>'+
        '<td><details><summary>Show '+(ex.wave4Candles||[]).length+' OHLC candles</summary><div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>Index</th><th>Time (UTC)</th><th>Open</th><th>High</th><th>Low</th><th>Close</th></tr></thead><tbody>'+
        (ex.wave4Candles||[]).map(c=>'<tr><td>'+fmt(c.index)+'</td><td>'+new Date(Number(c.time)).toISOString()+'</td><td>'+Number(c.open).toLocaleString('en-US',{maximumFractionDigits:8})+'</td><td>'+Number(c.high).toLocaleString('en-US',{maximumFractionDigits:8})+'</td><td>'+Number(c.low).toLocaleString('en-US',{maximumFractionDigits:8})+'</td><td>'+Number(c.close).toLocaleString('en-US',{maximumFractionDigits:8})+'</td></tr>').join('')+
        '</tbody></table></div></details></td></tr>'
      ).join(''):'<tr><td colspan="12">No eligible overlap examples captured</td></tr>';
      return '<h4>'+title+' Wave 4 · isolated overlap depth</h4>'+
        '<div class="metric-grid backtest-metrics">'+
        metric('Average overlap · Wave 1 range',avg.toFixed(3)+'%')+
        metric('Maximum overlap · Wave 1 range',x.maxPct.toFixed(3)+'%')+
        metric('Rolling overlap observations',fmt(x.count))+'</div>'+
        '<div class="backtest-table-wrap"><table class="backtest-table"><thead><tr>'+
        '<th>Example / depth / pivots</th><th>All six pivot prices</th><th>Wave lengths</th><th>Wave 1 end</th><th>Wave 2 path extreme</th><th>Wave 4 pivot</th><th>Wave 4 path extreme</th><th>Wave 4 candle path</th><th>Overlap amount</th><th>Overlap %</th><th>Wave 4 OHLC trace</th>'+
        '</tr></thead><tbody>'+samples+'</tbody></table></div>';
    }).join('');
    $('wave-validation-results').innerHTML=
      '<h3>Structural rule audit</h3><div class="metric-grid backtest-metrics">'+
      metric('Alternating 6-pivot sequences',fmt(d.sequences))+
      metric('Fully valid structural sequences',fmt(d.fullyValid))+
      metric('Bullish sequences',fmt(d.bullishSequences))+
      metric('Bearish sequences',fmt(d.bearishSequences))+
      metric('Grade A · valid sequences',fmt(d.gradeA))+
      metric('Grade B · valid sequences',fmt(d.gradeB))+
      metric('Grade C · valid sequences',fmt(d.gradeC))+'</div>'+
      '<h3>Cross-depth duplicate audit</h3><p class="muted">These totals are rolling snapshot observations. “Unique” means one pivot-index sequence counted once across Depth 2/3/5/8 within each snapshot; the same sequence can still recur in later snapshots.</p><div class="metric-grid backtest-metrics">'+
      metric('Unique pivot sequences',fmt(d.uniqueSequences))+
      metric('Duplicate depth observations',fmt(d.crossDepthDuplicateOccurrences))+
      metric('Unique fully valid sequences',fmt(d.uniqueFullyValid))+
      metric('Unique Grade A',fmt(d.uniqueGradeA))+
      metric('Unique Grade B',fmt(d.uniqueGradeB))+
      metric('Unique Grade C',fmt(d.uniqueGradeC))+'</div>'+
      '<div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>Structural rule</th><th>Passed</th><th>Failed</th><th>Pass rate</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
      '<h3>Wave 4 isolated investigation</h3>'+
      '<p class="muted">This test evaluates Wave 4 only when the same six-pivot sequence already passes Wave 2 origin, Wave 3 length and Wave 5 extension checks. This avoids mixing Wave 4 overlap with sequences that fail other core rules.</p>'+
      isolatedRows+overlapSections+
      '<div class="notice"><b>How to interpret:</b> The main structural table tests each rule independently. The isolated Wave 4 section uses only sequences that pass the other three core checks. Counts are rolling observations, so a sequence may recur across snapshots. These are structural diagnostics, not prediction accuracy or profitability. Audit path checks now match the live engine; live signal rules have not been changed.</div>';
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