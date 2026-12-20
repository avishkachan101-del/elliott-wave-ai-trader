const $ = id => document.getElementById(id);
const symbols={BTCUSDT:'BINANCE:BTCUSDT',ETHUSDT:'BINANCE:ETHUSDT',EURUSD:'FX:EURUSD',NASDAQ:'NASDAQ:NDX',GOLD:'OANDA:XAUUSD'};
const intervals={'15m':'15','1H':'60','4H':'240','1D':'D','1W':'W'};
const apiIntervals={'15m':'15m','1H':'1h','4H':'4h','1D':'1d','1W':'1w'};
let tvWidget=null,tvScriptPromise=null;
const fmt=n=>Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function loadTradingView(){
 const asset=$('asset').value,time=$('timeframe').value,container=$('tradingview-chart');
 $('analysis-asset').value=asset;$('analysis-time').value=time;container.innerHTML='';
 if(tvWidget){try{tvWidget.remove();}catch(e){}tvWidget=null;}
 container.innerHTML='<div class="chart-loading">Connecting to TradingView…</div>';
 if(!tvScriptPromise)tvScriptPromise=new Promise((resolve,reject)=>{if(window.TradingView){resolve();return;}const s=document.createElement('script');s.src='https://s3.tradingview.com/tv.js';s.onload=resolve;s.onerror=()=>reject(new Error('TradingView could not load'));document.head.appendChild(s);});
 tvScriptPromise.then(()=>{container.innerHTML='';tvWidget=new TradingView.widget({autosize:true,symbol:symbols[asset]||'BINANCE:BTCUSDT',interval:intervals[time]||'60',timezone:'Etc/UTC',theme:'dark',style:'1',locale:'en',enable_publishing:false,allow_symbol_change:true,hide_top_toolbar:false,hide_legend:false,save_image:false,container_id:'tradingview-chart',studies:[],withdateranges:true});}).catch(()=>{container.innerHTML='<div class="chart-loading">TradingView could not load. Check your connection and retry.</div>';});
}
function calculateRisk(){
 const bal=Number($('balance').value),risk=Number($('risk-percent').value),entry=Number($('entry').value),stop=Number($('stop').value);
 if(!(bal>0&&risk>0&&risk<=5&&entry>0&&stop>0&&entry!==stop)){$('risk-output').innerHTML='<span>Please enter valid positive values; risk must be 0.1%–5%.</span>';return;}
 const amount=bal*risk/100,qty=amount/Math.abs(entry-stop);
 $('risk-output').innerHTML='<span>Risk amount</span><strong>$'+fmt(amount)+'</strong><span>Stop distance</span><strong>'+fmt(Math.abs(entry-stop))+'</strong><span>Position quantity</span><strong>'+qty.toFixed(6)+' units</strong><small>Illustrative calculation excluding fees, slippage, leverage, lot sizes and contract specifications. Verify with your exchange before use.</small>';
 $('risk-preview').textContent='$'+fmt(amount);$('risk-preview-pct').textContent=risk.toFixed(2)+'%';$('balance-preview').textContent='$'+fmt(bal);$('risk-metric').textContent=risk.toFixed(1)+'%';
}
function showPage(id){
 document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===id));
 document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===id));
 const labels={overview:'Overview',analysis:'Wave Analysis',signals:'Trading Signals',risk:'Risk Manager',plans:'Plans & Billing',settings:'Settings'};
 $('page-title').textContent=labels[id]||'Overview';
 if(id==='overview')setTimeout(()=>{if(tvWidget&&tvWidget.resize)try{tvWidget.resize();}catch(e){}},100);
}
async function scanLiveCandles(){
 const asset=$('analysis-asset').value,time=$('analysis-time').value,out=$('wave-live-result'),summary=$('analysis-result');
 if(!['BTCUSDT','ETHUSDT'].includes(asset)){
  out.className='panel empty-state';out.textContent='The first scanner version supports BTCUSDT and ETHUSDT only. Other chart symbols will be added after separate data-source integration.';return;
 }
 out.className='panel empty-state';out.textContent='Fetching recent public market candles…';
 try{
  const url='https://api.binance.com/api/v3/klines?symbol='+asset+'&interval='+apiIntervals[time]+'&limit=500';
  const response=await fetch(url);
  if(!response.ok)throw new Error('Market data service returned HTTP '+response.status);
  const raw=await response.json();
  const bars=raw.map(k=>({time:k[0],open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
  const result=window.WavePilotEngine.analyze(bars),candidate=result.candidate;
  summary.className='panel';summary.innerHTML='<div class="analysis-result"><h3>'+asset+' · '+time+'</h3><p>Market candles loaded: '+result.barCount+' · Confirmed swing pivots: '+result.pivotCount+' · Last candle: '+new Date(result.updatedAt).toLocaleString()+'</p><p>Data source: Binance public spot candles. The latest candle may still be forming.</p></div>';
  if(!candidate){
   out.className='panel empty-state';out.innerHTML='<b>No valid five-wave candidate found in the latest swing sequence.</b><br>That is a valid scanner result. Wait for more price structure or test another timeframe. The tool does not force a BUY/SELL signal.';return;
  }
  const correction=result.correction;
  const correctionHtml=correction?'<h4>ABC Correction Detection</h4><p>'+correction.note+'</p>'+(correction.points.length?'<div class="wave-result-grid">'+correction.points.map((x,i)=>'<div class="wave-point"><small>Wave '+['A','B','C'][i]+'</small><b>'+fmt(x.price)+'</b></div>').join('')+'</div><ul><li>Wave B stays within Wave 5 extreme: '+(correction.rules.bWithinWave5?'Passed':'Not passed')+'</li><li>Wave C extends beyond Wave A: '+(correction.rules.cBeyondA?'Passed':'Not passed')+'</li></ul>':'')+'<p><small>ABC checks are simplified zigzag-style heuristics. Flats, triangles, complex corrections and alternate counts are not yet evaluated.</small></p>':'';
  const p=candidate.points,w=candidate.waves,f=candidate.fib;
  const money=p.map(x=>fmt(x.price));
  out.className='panel';out.innerHTML='<div class="analysis-result"><h3>'+candidate.direction.toUpperCase()+' five-wave candidate</h3><p>Heuristic Elliott Wave rule scan · '+candidate.score+'% of the implemented structural checks passed. This is not a probability of success.</p><div class="wave-result-grid">'+p.map((x,i)=>'<div class="wave-point"><small>'+(i===0?'Origin':'Wave '+i)+'</small><b>'+money[i]+'</b></div>').join('')+'</div><h4>Fibonacci measurements</h4><ul><li>Wave 2 retracement: '+(f.wave2Retracement*100).toFixed(1)+'%</li><li>Wave 3 / Wave 1: '+f.wave3Extension.toFixed(2)+'×</li><li>Wave 4 retracement: '+(f.wave4Retracement*100).toFixed(1)+'%</li></ul><h4>Rule checks</h4><ul><li>Wave 2 does not retrace beyond origin: '+(candidate.rules.wave2WithinStart?'Passed':'Failed')+'</li><li>Wave 3 is not the shortest motive wave: '+(candidate.rules.wave3NotShortest?'Passed':'Failed')+'</li><li>Wave 4 overlap check: '+(candidate.rules.noWave4Overlap?'Passed':'Failed')+'</li><li>Wave 5 extends beyond Wave 3: '+(candidate.rules.wave5ExtendsWave3?'Passed':'Failed')+'</li></ul>'+correctionHtml+'<p><b>Important:</b> Preliminary pivot-based analysis only. A passing checklist is not a probability of success or a confirmed wave count. The scanner does not evaluate all Elliott Wave guidelines, alternate degrees or full market context. No entry, stop-loss or take-profit signal is issued.</p></div>';
 }catch(error){out.className='panel empty-state';out.textContent='Could not retrieve or analyze candles: '+error.message+'. Check your internet connection or try again later.';}
}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.goto)));
$('refresh').addEventListener('click',loadTradingView);$('asset').addEventListener('change',loadTradingView);$('timeframe').addEventListener('change',loadTradingView);
$('analyze-btn').addEventListener('click',()=>{showPage('analysis');scanLiveCandles();});
$('analysis-run').addEventListener('click',scanLiveCandles);$('calculate').addEventListener('click',calculateRisk);
window.addEventListener('resize',()=>{if(tvWidget&&tvWidget.resize)try{tvWidget.resize();}catch(e){}});
loadTradingView();calculateRisk();
