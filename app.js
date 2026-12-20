const $ = id => document.getElementById(id);
const intervals = ['1m','3m','5m','15m','30m','1h','2h','4h','6h','8h','12h','1d','3d','1w','1M'];
const forexPairs = ['EURUSD','GBPUSD','USDJPY','USDCHF','USDCAD','AUDUSD','NZDUSD','EURGBP','EURJPY','EURCHF','EURAUD','EURNZD','EURCAD','GBPJPY','GBPCHF','GBPAUD','GBPCAD','GBPNZD','AUDJPY','AUDCAD','AUDCHF','AUDNZD','CADJPY','CADCHF','NZDJPY','NZDCAD','NZDCHF','USDTRY','USDZAR','USDMXN','USDSEK','USDNOK','USDPLN'];
const tvForex = {EURUSD:'FX:EURUSD',GBPUSD:'FX:GBPUSD',USDJPY:'FX:USDJPY',USDCHF:'FX:USDCHF',USDCAD:'FX:USDCAD',AUDUSD:'FX:AUDUSD',NZDUSD:'FX:NZDUSD',EURGBP:'FX:EURGBP',EURJPY:'FX:EURJPY',EURCHF:'FX:EURCHF',EURAUD:'FX:EURAUD',EURNZD:'FX:EURNZD',EURCAD:'FX:EURCAD',GBPJPY:'FX:GBPJPY',GBPCHF:'FX:GBPCHF',GBPAUD:'FX:GBPAUD',GBPCAD:'FX:GBPCAD',GBPNZD:'FX:GBPNZD',AUDJPY:'FX:AUDJPY',AUDCAD:'FX:AUDCAD',AUDCHF:'FX:AUDCHF',AUDNZD:'FX:AUDNZD',CADJPY:'FX:CADJPY',CADCHF:'FX:CADCHF',NZDJPY:'FX:NZDJPY',NZDCAD:'FX:NZDCAD',NZDCHF:'FX:NZDCHF',USDTRY:'FX_IDC:USDTRY',USDZAR:'FX_IDC:USDZAR',USDMXN:'FX_IDC:USDMXN',USDSEK:'FX:USDSEK',USDNOK:'FX:USDNOK',USDPLN:'FX:USDPLN'};
const tvIntervals = {'1m':'1','3m':'3','5m':'5','15m':'15','30m':'30','1h':'60','2h':'120','4h':'240','6h':'360','8h':'480','12h':'720','1d':'D','3d':'3D','1w':'W','1M':'M'};
let tvWidget=null,tvScriptPromise=null,spotSymbols=[],futureSymbols=[];
const fmt=n=>Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function marketMode(){return $('market-type')?.value||'spot';}
function selectedAsset(){return $('asset')?.value||'BTCUSDT';}
function selectedTime(){return $('timeframe')?.value||'1h';}
function setOptions(select,values,preferred){if(!select)return;const old=select.value;select.innerHTML=values.map(v=>'<option value="'+v+'">'+v+'</option>').join('');select.value=values.includes(old)?old:(values.includes(preferred)?preferred:values[0]);}
function syncAnalysisSelectors(){if($('analysis-market'))$('analysis-market').value=marketMode();setOptions($('analysis-asset'),currentAssets(),selectedAsset());setOptions($('analysis-time'),intervals,selectedTime());}
function currentAssets(){const mode=marketMode();if(mode==='forex')return forexPairs;if(mode==='futures')return futureSymbols.length?futureSymbols:['BTCUSDT'];return spotSymbols.length?spotSymbols:['BTCUSDT'];}
function syncMarketSelectors(){setOptions($('asset'),currentAssets(), 'BTCUSDT');syncAnalysisSelectors();}
async function loadExchangeSymbols(){
 try{const [s,f]=await Promise.all([fetch('https://api.binance.com/api/v3/exchangeInfo').then(r=>{if(!r.ok)throw Error('Spot exchange info HTTP '+r.status);return r.json()}),fetch('https://fapi.binance.com/fapi/v1/exchangeInfo').then(r=>{if(!r.ok)throw Error('Futures exchange info HTTP '+r.status);return r.json()})]);
 spotSymbols=s.symbols.filter(x=>x.status==='TRADING'&&x.isSpotTradingAllowed).map(x=>x.symbol).sort();
 futureSymbols=f.symbols.filter(x=>x.status==='TRADING'&&x.contractType==='PERPETUAL').map(x=>x.symbol).sort();
 syncMarketSelectors();loadTradingView();
 }catch(e){console.warn('Could not refresh Binance instrument list:',e);syncMarketSelectors();}
}
function tvSymbol(){const mode=marketMode(),asset=selectedAsset();if(mode==='forex')return tvForex[asset]||'FX:'+asset;return (mode==='futures'?'BINANCE:':'BINANCE:')+asset;}
function loadTradingView(){
 const container=$('tradingview-chart');if(!container)return;
 const asset=selectedAsset(),time=selectedTime();if($('analysis-asset'))$('analysis-asset').value=asset;if($('analysis-time'))$('analysis-time').value=time;
 container.innerHTML='<div class="chart-loading">Connecting to TradingView…</div>';if(tvWidget){try{tvWidget.remove();}catch(e){}tvWidget=null;}
 if(!tvScriptPromise)tvScriptPromise=new Promise((resolve,reject)=>{if(window.TradingView){resolve();return;}const s=document.createElement('script');s.src='https://s3.tradingview.com/tv.js';s.onload=resolve;s.onerror=()=>reject(Error('TradingView could not load'));document.head.appendChild(s);});
 tvScriptPromise.then(()=>{container.innerHTML='';tvWidget=new TradingView.widget({autosize:true,symbol:tvSymbol(),interval:tvIntervals[time]||'60',timezone:'Etc/UTC',theme:'dark',style:'1',locale:'en',enable_publishing:false,allow_symbol_change:true,hide_top_toolbar:false,hide_legend:false,save_image:false,container_id:'tradingview-chart',studies:[],withdateranges:true});}).catch(()=>container.innerHTML='<div class="chart-loading">TradingView could not load. Check your connection and retry.</div>');
}
function calculateRisk(){
 const bal=Number($('balance').value),risk=Number($('risk-percent').value),entry=Number($('entry').value),stop=Number($('stop').value);
 if(!(bal>0&&risk>0&&risk<=5&&entry>0&&stop>0&&entry!==stop)){$('risk-output').innerHTML='<span>Please enter valid positive values; risk must be 0.1%–5%.</span>';return;}
 const amount=bal*risk/100,qty=amount/Math.abs(entry-stop);
 $('risk-output').innerHTML='<span>Risk amount</span><strong>$'+fmt(amount)+'</strong><span>Stop distance</span><strong>'+fmt(Math.abs(entry-stop))+'</strong><span>Position quantity</span><strong>'+qty.toFixed(6)+' units</strong><small>Illustrative calculation excluding fees, slippage, leverage, lot sizes and contract specifications. Verify with your exchange before use.</small>';
 $('risk-preview').textContent='$'+fmt(amount);$('risk-preview-pct').textContent=risk.toFixed(2)+'%';$('balance-preview').textContent='$'+fmt(bal);$('risk-metric').textContent=risk.toFixed(1)+'%';
}
function showPage(id){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===id));document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===id));const labels={overview:'Overview',analysis:'Wave Analysis',signals:'Trading Signals',risk:'Risk Manager',plans:'Plans & Billing',settings:'Settings'};$('page-title').textContent=labels[id]||'Overview';if(id==='overview')setTimeout(()=>{if(tvWidget&&tvWidget.resize)try{tvWidget.resize()}catch(e){}},100);}

let autoScanRunning=false;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function runAutomaticScan(){
 if(autoScanRunning)return;
 const mode=$('analysis-market').value,time=$('analysis-time').value;
 const status=$('auto-scan-status'),results=$('auto-scan-results'),run=$('auto-scan-run');
 if(mode==='forex'){status.textContent='Forex automatic scanning is not enabled yet. A licensed Forex OHLC provider is required.';results.textContent='No Forex scan was run.';return;}
 autoScanRunning=true;run.disabled=true;results.className='empty-state';results.textContent='Preparing market list…';
 status.textContent='Loading 24-hour market activity…';
 try{
  const futures=mode==='futures';
  const tickerUrl=futures?'https://fapi.binance.com/fapi/v1/ticker/24hr':'https://api.binance.com/api/v3/ticker/24hr';
  const tr=await fetch(tickerUrl);if(!tr.ok)throw Error('Ticker service HTTP '+tr.status);
  const tickers=await tr.json();
  const allowed=new Set(currentAssets());
  const limit=Number($('auto-scan-limit').value)||20;
  const chosen=tickers.filter(t=>allowed.has(t.symbol)&&t.symbol.endsWith('USDT')&&Number(t.quoteVolume)>0)
    .sort((a,b)=>Number(b.quoteVolume)-Number(a.quoteVolume)).slice(0,limit);
  if(!chosen.length)throw Error('No eligible USDT pairs were returned for this market.');
  const base=futures?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
  const found=[],errors=[];
  results.className='';results.innerHTML='<p>Scanning '+chosen.length+' active pairs…</p>';
  for(let i=0;i<chosen.length;i++){
   const symbol=chosen[i].symbol;
   status.textContent='Scanning '+(i+1)+' / '+chosen.length+': '+symbol+' · '+time;
   try{
    const response=await fetch(base+'?symbol='+encodeURIComponent(symbol)+'&interval='+encodeURIComponent(time)+'&limit=200');
    if(!response.ok)throw Error('HTTP '+response.status);
    const raw=await response.json();
    const bars=raw.map(k=>({time:k[0],open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
    const analysis=window.WavePilotEngine.analyze(bars);
    if(analysis.candidate)found.push({symbol,direction:analysis.candidate.direction,score:analysis.candidate.score,price:bars[bars.length-1].close,volume:Number(chosen[i].quoteVolume)});
   }catch(e){errors.push(symbol+' ('+e.message+')');}
   results.innerHTML='<p>Completed '+(i+1)+' / '+chosen.length+' pairs. Valid candidates: '+found.length+'</p>';
   await wait(120);
  }
  found.sort((a,b)=>b.score-a.score||b.volume-a.volume);
  status.textContent='Scan complete · '+chosen.length+' pairs checked · '+found.length+' candidate(s) · '+errors.length+' data error(s).';
  if(found.length){
   results.className='';results.innerHTML='<h3>Potential Elliott Wave candidates</h3><p>Sorted by implemented rule checks, then 24-hour quote volume. Score is not a win probability.</p><div class="auto-scan-table"><div class="auto-scan-row auto-scan-head"><span>Pair</span><span>Direction</span><span>Checks</span><span>Last price</span></div>'+found.map(x=>'<div class="auto-scan-row"><b>'+x.symbol+'</b><span>'+x.direction.toUpperCase()+'</span><span>'+x.score+'%</span><span>'+fmt(x.price)+'</span></div>').join('')+'</div>';
  }else{results.className='empty-state';results.textContent='No valid five-wave candidates found among the '+chosen.length+' scanned pairs. This is a valid result; no forced signal was generated.';}
  if(errors.length)results.innerHTML+='<p class="scan-errors">Data errors: '+errors.slice(0,8).join(', ')+(errors.length>8?' and '+(errors.length-8)+' more':'')+'</p>';
 }catch(e){status.textContent='Automatic scan stopped: '+e.message;results.className='empty-state';results.textContent='Could not complete the scan. Check the connection and try again.';}
 finally{autoScanRunning=false;run.disabled=false;}
}

function renderWaveComparison(comparison){
 const card=(label,item)=>{if(!item)return '<article class="comparison-card unavailable"><h4>'+label+'</h4><b>No valid count found</b><p>The latest swings did not pass all four implemented structural checks.</p></article>';const pts=item.points;return '<article class="comparison-card '+label.toLowerCase()+'"><h4>'+label+' scenario</h4><div class="comparison-score">'+item.score+'% <small>rule checks passed</small></div><p>Latest Wave 5: <b>'+fmt(pts[5].price)+'</b></p><p>W2 retracement: '+(item.fib.wave2Retracement*100).toFixed(1)+'% · W3/W1: '+item.fib.wave3Extension.toFixed(2)+'×</p><p>W4 retracement: '+(item.fib.wave4Retracement*100).toFixed(1)+'%</p></article>';};
 return '<section class="wave-comparison"><h3>Bullish vs Bearish alternative counts</h3><p>Both directions are evaluated independently on the same candle set. A missing count means the current swing sequence did not pass the scanner rules.</p><div class="comparison-grid">'+card('Bullish',comparison?.bullish)+card('Bearish',comparison?.bearish)+'</div><p class="comparison-note">These are heuristic alternatives, not probabilities or trade signals. If both appear, neither is automatically preferred as a trading recommendation.</p></section>';
}
async function scanLiveCandles(){
 const mode=$('analysis-market').value,asset=$('analysis-asset').value,time=$('analysis-time').value,out=$('wave-live-result'),summary=$('analysis-result');
 if(mode==='forex'){out.className='panel empty-state';out.textContent='Forex pair selected: '+asset+'. Chart preview is available through TradingView, but live OHLC scanning needs a licensed Forex data provider and a secure server-side API connection. No simulated Forex signal will be shown.';summary.className='panel';summary.textContent='Forex data adapter is prepared as the next integration step. Do not treat chart display as a live scanner feed.';return;}
 out.className='panel empty-state';out.textContent='Fetching recent '+(mode==='futures'?'Binance USDⓈ-M Futures':'Binance Spot')+' candles…';
 try{
  const base=mode==='futures'?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
  const url=base+'?symbol='+encodeURIComponent(asset)+'&interval='+encodeURIComponent(time)+'&limit=500';
  const response=await fetch(url);if(!response.ok)throw Error('Market data service returned HTTP '+response.status);
  const raw=await response.json(),bars=raw.map(k=>({time:k[0],open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
  const result=window.WavePilotEngine.analyze(bars),candidate=result.candidate;const comparisonHtml=renderWaveComparison(result.comparison);
  summary.className='panel';summary.innerHTML='<div class="analysis-result"><h3>'+asset+' · '+time+' · Binance '+(mode==='futures'?'USDⓈ-M Futures':'Spot')+'</h3><p>Market candles loaded: '+result.barCount+' · Confirmed swing pivots: '+result.pivotCount+' · Last candle: '+new Date(result.updatedAt).toLocaleString()+'</p><p>Data source: Binance public '+(mode==='futures'?'USDⓈ-M Futures':'Spot')+' candles. Latest candle may still be forming.</p></div>';
  if(!candidate){out.className='panel';out.innerHTML=comparisonHtml+'<div class="empty-state"><b>No valid overall five-wave candidate found in the latest swing sequence.</b><br>Neither side currently meets all implemented structural checks. This is a valid result; no forced BUY/SELL signal is generated.</div>';return;}
  const correction=result.correction,p=candidate.points,f=candidate.fib;
  const correctionHtml=correction?'<h4>ABC Correction Detection</h4><p>'+correction.note+'</p>'+(correction.points.length?'<div class="wave-result-grid">'+correction.points.map((x,i)=>'<div class="wave-point"><small>Wave '+['A','B','C'][i]+'</small><b>'+fmt(x.price)+'</b></div>').join('')+'</div><ul><li>Wave B stays within Wave 5 extreme: '+(correction.rules.bWithinWave5?'Passed':'Not passed')+'</li><li>Wave C extends beyond Wave A: '+(correction.rules.cBeyondA?'Passed':'Not passed')+'</li></ul>':'')+'<p><small>ABC checks are simplified zigzag-style heuristics. Flats, triangles, complex corrections and alternate counts are not yet evaluated.</small></p>':'';
  out.className='panel';out.innerHTML=comparisonHtml+'<div class="analysis-result"><h3>'+candidate.direction.toUpperCase()+' five-wave candidate</h3><p>Heuristic Elliott Wave rule scan · '+candidate.score+'% of implemented structural checks passed. This is not a probability of success.</p><div class="wave-result-grid">'+p.map((x,i)=>'<div class="wave-point"><small>'+(i===0?'Origin':'Wave '+i)+'</small><b>'+fmt(x.price)+'</b></div>').join('')+'</div><h4>Fibonacci measurements</h4><ul><li>Wave 2 retracement: '+(f.wave2Retracement*100).toFixed(1)+'%</li><li>Wave 3 / Wave 1: '+f.wave3Extension.toFixed(2)+'×</li><li>Wave 4 retracement: '+(f.wave4Retracement*100).toFixed(1)+'%</li></ul><h4>Rule checks</h4><ul><li>Wave 2 does not retrace beyond origin: '+(candidate.rules.wave2WithinStart?'Passed':'Failed')+'</li><li>Wave 3 is not the shortest motive wave: '+(candidate.rules.wave3NotShortest?'Passed':'Failed')+'</li><li>Wave 4 overlap check: '+(candidate.rules.noWave4Overlap?'Passed':'Failed')+'</li><li>Wave 5 extends beyond Wave 3: '+(candidate.rules.wave5ExtendsWave3?'Passed':'Failed')+'</li></ul>'+correctionHtml+'<p><b>Important:</b> Preliminary pivot-based analysis only. A passing checklist is not a probability of success or a confirmed wave count. No entry, stop-loss or take-profit signal is issued.</p></div>';
 }catch(error){out.className='panel empty-state';out.textContent='Could not retrieve or analyze candles: '+error.message+'. Check your connection or try another symbol/timeframe.';}
}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.goto)));
$('refresh').addEventListener('click',loadTradingView);$('asset').addEventListener('change',loadTradingView);$('timeframe').addEventListener('change',loadTradingView);
$('market-type').addEventListener('change',()=>{syncMarketSelectors();loadTradingView();});
$('analysis-market').addEventListener('change',()=>{const mode=$('analysis-market').value;$('market-type').value=mode;syncMarketSelectors();$('analysis-market').value=mode;loadTradingView();});
$('analysis-asset').addEventListener('change',()=>{$('asset').value=$('analysis-asset').value;loadTradingView();});
$('analysis-time').addEventListener('change',()=>{$('timeframe').value=$('analysis-time').value;loadTradingView();});
$('analyze-btn').addEventListener('click',()=>{showPage('analysis');scanLiveCandles();});
$('analysis-run').addEventListener('click',scanLiveCandles);$('auto-scan-run').addEventListener('click',runAutomaticScan);$('calculate').addEventListener('click',calculateRisk);
window.addEventListener('resize',()=>{if(tvWidget&&tvWidget.resize)try{tvWidget.resize()}catch(e){}});
syncMarketSelectors();loadExchangeSymbols();loadTradingView();calculateRisk();
