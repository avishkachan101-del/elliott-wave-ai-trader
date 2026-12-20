const $ = id => document.getElementById(id);
const symbols = {BTCUSDT:'BINANCE:BTCUSDT',ETHUSDT:'BINANCE:ETHUSDT',EURUSD:'FX:EURUSD',NASDAQ:'NASDAQ:NDX',GOLD:'OANDA:XAUUSD'};
const intervals = {'15m':'15','1H':'60','4H':'240','1D':'D','1W':'W'};
let tvWidget = null;
let tvScriptPromise = null;
const fmt = n => Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function loadTradingView(){
  const asset = $('asset').value;
  const timeframe = $('timeframe').value;
  const container = $('tradingview-chart');
  $('analysis-asset').value = asset;
  $('analysis-time').value = timeframe;
  container.innerHTML = '';
  if(tvWidget){try{tvWidget.remove();}catch(e){} tvWidget=null;}
  container.innerHTML = '<div class="chart-loading">Connecting to TradingView…</div>';
  if(!tvScriptPromise){
    tvScriptPromise = new Promise((resolve,reject)=>{
      if(window.TradingView){resolve();return;}
      const script=document.createElement('script');
      script.src='https://s3.tradingview.com/tv.js';
      script.onload=resolve;
      script.onerror=()=>reject(new Error('TradingView script could not load'));
      document.head.appendChild(script);
    });
  }
  tvScriptPromise.then(()=>{
    container.innerHTML='';
    tvWidget=new TradingView.widget({
      autosize:true,
      symbol:symbols[asset]||'BINANCE:BTCUSDT',
      interval:intervals[timeframe]||'60',
      timezone:'Etc/UTC',
      theme:'dark',
      style:'1',
      locale:'en',
      enable_publishing:false,
      allow_symbol_change:true,
      hide_top_toolbar:false,
      hide_legend:false,
      save_image:false,
      container_id:'tradingview-chart',
      studies:[],
      withdateranges:true
    });
  }).catch(()=>{
    container.innerHTML='<div class="chart-loading">TradingView could not load. Check your internet connection or try again later.</div>';
  });
}
function calculateRisk(){
  const bal=Number($('balance').value),risk=Number($('risk-percent').value),entry=Number($('entry').value),stop=Number($('stop').value);
  if(!(bal>0&&risk>0&&risk<=5&&entry>0&&stop>0&&entry!==stop)){
    $('risk-output').innerHTML='<span>Please enter valid positive values; risk must be 0.1%–5%.</span>';return;
  }
  const amount=bal*risk/100,qty=amount/Math.abs(entry-stop);
  $('risk-output').innerHTML='<span>Risk amount</span><strong>$'+fmt(amount)+'</strong><span>Stop distance</span><strong>'+fmt(Math.abs(entry-stop))+'</strong><span>Position quantity</span><strong>'+qty.toFixed(6)+' units</strong><small>Illustrative calculation excluding fees, slippage, leverage, lot sizes and contract specifications. Verify with your exchange before use.</small>';
  $('risk-preview').textContent='$'+fmt(amount);
  $('risk-preview-pct').textContent=risk.toFixed(2)+'%';
  $('balance-preview').textContent='$'+fmt(bal);
  $('risk-metric').textContent=risk.toFixed(1)+'%';
}
function showAnalysis(){
  const asset=$('analysis-asset').value,time=$('analysis-time').value;
  $('analysis-result').innerHTML='<div class="analysis-result"><h3>'+asset+' · '+time+'</h3><p><b>Analysis engine: not connected yet.</b> The TradingView chart provides live charting, but it does not automatically create a verified Elliott Wave count.</p><ul><li>Next step: retrieve historical OHLC candles from a market-data provider.</li><li>Then: detect swing pivots and evaluate Elliott Wave rules.</li><li>Finally: show primary and alternate counts with explicit invalidation levels.</li></ul><p>No BUY/SELL signal is generated until the analysis is backed by market data and validated rules.</p></div>';
}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.goto)));
function showPage(id){
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===id));
  document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===id));
  const labels={overview:'Overview',analysis:'Wave Analysis',signals:'Trading Signals',risk:'Risk Manager',plans:'Plans & Billing',settings:'Settings'};
  $('page-title').textContent=labels[id]||'Overview';
  if(id==='overview')setTimeout(()=>{if(tvWidget&&tvWidget.resize)try{tvWidget.resize();}catch(e){}},100);
}
$('refresh').addEventListener('click',loadTradingView);
$('asset').addEventListener('change',loadTradingView);
$('timeframe').addEventListener('change',loadTradingView);
$('analyze-btn').addEventListener('click',()=>{showPage('analysis');showAnalysis();});
$('analysis-run').addEventListener('click',showAnalysis);
$('calculate').addEventListener('click',calculateRisk);
window.addEventListener('resize',()=>{if(tvWidget&&tvWidget.resize)try{tvWidget.resize();}catch(e){}});
loadTradingView();
calculateRisk();
