const $ = id => document.getElementById(id);
const intervals = ['1m','3m','5m','15m','30m','1h','2h','4h','6h','8h','12h','1d','3d','1w','1M'];
const forexPairs = ['EURUSD','GBPUSD','USDJPY','USDCHF','USDCAD','AUDUSD','NZDUSD','EURGBP','EURJPY','EURCHF','EURAUD','EURNZD','EURCAD','GBPJPY','GBPCHF','GBPAUD','GBPCAD','GBPNZD','AUDJPY','AUDCAD','AUDCHF','AUDNZD','CADJPY','CADCHF','NZDJPY','NZDCAD','NZDCHF','USDTRY','USDZAR','USDMXN','USDSEK','USDNOK','USDPLN'];
const tvForex = {EURUSD:'FX:EURUSD',GBPUSD:'FX:GBPUSD',USDJPY:'FX:USDJPY',USDCHF:'FX:USDCHF',USDCAD:'FX:USDCAD',AUDUSD:'FX:AUDUSD',NZDUSD:'FX:NZDUSD',EURGBP:'FX:EURGBP',EURJPY:'FX:EURJPY',EURCHF:'FX:EURCHF',EURAUD:'FX:EURAUD',EURNZD:'FX:EURNZD',EURCAD:'FX:EURCAD',GBPJPY:'FX:GBPJPY',GBPCHF:'FX:GBPCHF',GBPAUD:'FX:GBPAUD',GBPCAD:'FX:GBPCAD',GBPNZD:'FX:GBPNZD',AUDJPY:'FX:AUDJPY',AUDCAD:'FX:AUDCAD',AUDCHF:'FX:AUDCHF',AUDNZD:'FX:AUDNZD',CADJPY:'FX:CADJPY',CADCHF:'FX:CADCHF',NZDJPY:'FX:NZDJPY',NZDCAD:'FX:NZDCAD',NZDCHF:'FX:NZDCHF',USDTRY:'FX_IDC:USDTRY',USDZAR:'FX_IDC:USDZAR',USDMXN:'FX_IDC:USDMXN',USDSEK:'FX:USDSEK',USDNOK:'FX:USDNOK',USDPLN:'FX:USDPLN'};
const tvIntervals = {'1m':'1','3m':'3','5m':'5','15m':'15','30m':'30','1h':'60','2h':'120','4h':'240','6h':'360','8h':'480','12h':'720','1d':'D','3d':'3D','1w':'W','1M':'M'};
const tvWidgets=Object.create(null);let tvLoadGeneration=0,tvScriptPromise=null,spotSymbols=[],futureSymbols=[];
const fmt=n=>{const value=Number(n);if(!Number.isFinite(value))return '—';const abs=Math.abs(value);const digits=abs>=1000?2:abs>=1?4:abs>=0.01?8:10;return value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:digits});};
function marketMode(){return $('market-type')?.value||'spot';}
function selectedAsset(){return $('asset')?.value||'BTCUSDT';}
function selectedTime(){return $('timeframe')?.value||'1h';}
function setOptions(select,values,preferred){if(!select)return;const old=select.value;const options=values.map(v=>'<option value="'+v+'"></option>').join('');if(select.tagName==='INPUT'){const list=$(select.getAttribute('list'));if(list)list.innerHTML=options;select.value=values.includes(old)?old:(values.includes(preferred)?preferred:(values[0]||''));return;}select.innerHTML=values.map(v=>'<option value="'+v+'">'+v+'</option>').join('');select.value=values.includes(old)?old:(values.includes(preferred)?preferred:values[0]);}
function syncAnalysisSelectors(){if($('analysis-market'))$('analysis-market').value=marketMode();setOptions($('analysis-asset'),currentAssets(),selectedAsset());setOptions($('analysis-time'),intervals,selectedTime());refreshPairPickers();}
function currentAssets(){const mode=marketMode();if(mode==='forex')return forexPairs;if(mode==='futures')return futureSymbols.length?futureSymbols:['BTCUSDT'];return spotSymbols.length?spotSymbols:['BTCUSDT'];}
function renderPairPicker(inputId){
 const input=$(inputId),picker=$(inputId+'-picker');if(!input||!picker)return;
 const trigger=$(inputId+'-pair-trigger'),menu=$(inputId+'-pair-menu'),search=menu.querySelector('.pair-search'),list=menu.querySelector('.pair-options'),count=menu.querySelector('.pair-count');
 const values=currentAssets(),selected=input.value||values[0]||'';
 trigger.querySelector('b').textContent=selected;count.textContent=values.length+' pairs';
 const render=()=>{
  const q=search.value.trim().toUpperCase(),matches=values.filter(v=>v.includes(q));
  list.innerHTML=matches.length?matches.map(v=>'<button type="button" class="pair-option'+(v===input.value?' selected':'')+'" data-pair="'+v+'"><span class="pair-coin-icon">'+(v==='BTCUSDT'?'₿':v==='ETHUSDT'?'◆':v.slice(0,1))+'</span><span class="pair-option-name"><b>'+v+'</b><small>'+ (marketMode()==='forex'?'FOREX':marketMode()==='futures'?'USDⓈ-M PERPETUAL':'BINANCE SPOT')+'</small></span><span class="pair-option-check">'+(v===input.value?'✓':'')+'</span></button>').join(''):'<div class="pair-empty">No matching pairs found.</div>';
 };
 trigger.onclick=()=>{const opening=menu.hidden;document.querySelectorAll('.pair-menu').forEach(m=>m.hidden=true);document.querySelectorAll('.pair-trigger').forEach(b=>b.setAttribute('aria-expanded','false'));menu.hidden=!opening;trigger.setAttribute('aria-expanded',String(opening));if(opening){search.value='';render();search.focus();}};
 search.oninput=render;
 list.onclick=e=>{const option=e.target.closest('[data-pair]');if(!option)return;input.value=option.dataset.pair;trigger.querySelector('b').textContent=input.value;menu.hidden=true;trigger.setAttribute('aria-expanded','false');input.dispatchEvent(new Event('change',{bubbles:true}));};
}
function refreshPairPickers(){renderPairPicker('asset');renderPairPicker('analysis-asset');}
document.addEventListener('click',e=>{if(!e.target.closest('.pair-picker')){document.querySelectorAll('.pair-menu').forEach(m=>m.hidden=true);document.querySelectorAll('.pair-trigger').forEach(b=>b.setAttribute('aria-expanded','false'));}});

function syncMarketSelectors(){setOptions($('asset'),currentAssets(), 'BTCUSDT');syncAnalysisSelectors();refreshPairPickers();}
async function loadExchangeSymbols(){
 try{const [s,f]=await Promise.all([fetch('https://api.binance.com/api/v3/exchangeInfo').then(r=>{if(!r.ok)throw Error('Spot exchange info HTTP '+r.status);return r.json()}),fetch('https://fapi.binance.com/fapi/v1/exchangeInfo').then(r=>{if(!r.ok)throw Error('Futures exchange info HTTP '+r.status);return r.json()})]);
 spotSymbols=s.symbols.filter(x=>x.status==='TRADING'&&x.isSpotTradingAllowed).map(x=>x.symbol).sort();
 futureSymbols=f.symbols.filter(x=>x.status==='TRADING'&&x.contractType==='PERPETUAL').map(x=>x.symbol).sort();
 syncMarketSelectors();loadTradingView();
 }catch(e){console.warn('Could not refresh Binance instrument list:',e);syncMarketSelectors();}
}
function tvSymbol(){const mode=marketMode(),asset=selectedAsset();if(mode==='forex')return tvForex[asset]||'FX:'+asset;return (mode==='futures'?'BINANCE:':'BINANCE:')+asset;}
function loadTradingView(){
 const ids=['tradingview-chart'];
 const containers=ids.map(id=>({id,container:$(id)})).filter(item=>item.container);
 if(!containers.length)return;
 const asset=selectedAsset(),time=selectedTime(),symbol=tvSymbol(),interval=tvIntervals[time]||'60';
 if($('analysis-asset'))$('analysis-asset').value=asset;
 if($('analysis-time'))$('analysis-time').value=time;
 const generation=++tvLoadGeneration;
 containers.forEach(({id,container})=>{
  container.innerHTML='<div class="chart-loading">Connecting to TradingView…</div>';
  if(tvWidgets[id]){try{tvWidgets[id].remove();}catch(e){}delete tvWidgets[id];}
 });
 if(!tvScriptPromise)tvScriptPromise=new Promise((resolve,reject)=>{
  if(window.TradingView){resolve();return;}
  const s=document.createElement('script');s.src='https://s3.tradingview.com/tv.js';
  s.onload=resolve;s.onerror=()=>reject(Error('TradingView could not load'));
  document.head.appendChild(s);
 });
 tvScriptPromise.then(()=>{
  if(generation!==tvLoadGeneration)return;
  containers.forEach(({id,container})=>{
   if(!container.isConnected)return;
   try{
    container.innerHTML='';
    tvWidgets[id]=new TradingView.widget({
     autosize:true,symbol,interval,timezone:'Etc/UTC',theme:'dark',style:'1',locale:'en',
     enable_publishing:false,allow_symbol_change:true,hide_top_toolbar:false,hide_legend:false,
     save_image:false,container_id:id,studies:[],withdateranges:true,enable_scroll:true,
     enable_zoom:true,enabled_features:['mouse_wheel_scale','axis_pressed_mouse_move']
    });
   }catch(error){
    container.innerHTML='<div class="chart-loading">TradingView chart could not initialize. Retry after checking your connection.</div>';
    console.warn('TradingView widget initialization failed for '+id,error);
   }
  });
 }).catch(error=>{
  if(generation!==tvLoadGeneration)return;
  containers.forEach(({container})=>container.innerHTML='<div class="chart-loading">TradingView could not load. Check your connection and retry.</div>');
  console.warn('TradingView script unavailable:',error);
 });
}
function resizeTradingViewCharts(){
 Object.values(tvWidgets).forEach(widget=>{if(widget&&typeof widget.resize==='function')try{widget.resize();}catch(e){}});
}

// Customer signal chart: Binance candles plus automatic Entry / SL / TP price lines.
let signalChart=null,signalCandleSeries=null,signalChartResizeObserver=null,signalChartPriceLines=[],signalChartRefreshTimer=null,signalChartHasData=false,signalChartDataKey='',signalChartLoadGeneration=0;
function initSignalChart(){
 const container=$('signal-tradingview-chart');if(!container||signalChart)return;
 container.innerHTML='';
 if(!window.LightweightCharts||typeof window.LightweightCharts.createChart!=='function'){
  container.innerHTML='<div class="chart-loading">The live chart library could not load. Check your connection and refresh.</div>';return;
 }
 signalChart=window.LightweightCharts.createChart(container,{
  width:Math.max(320,container.clientWidth),height:460,
  layout:{background:{type:'solid',color:'#0b1422'},textColor:'#aebdd2',fontFamily:'Inter, sans-serif'},
  grid:{vertLines:{color:'rgba(105,132,164,.10)'},horzLines:{color:'rgba(105,132,164,.10)'}},
  rightPriceScale:{visible:true,borderVisible:true,ticksVisible:true,entireTextOnly:false,minimumWidth:92,borderColor:'rgba(105,132,164,.35)',scaleMargins:{top:.12,bottom:.12}},
  timeScale:{borderColor:'rgba(105,132,164,.25)',timeVisible:true,secondsVisible:false},
  crosshair:{mode:window.LightweightCharts.CrosshairMode?.Normal??0},
  handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},
  handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true}
 });
 signalCandleSeries=signalChart.addCandlestickSeries({
  upColor:'#20b887',downColor:'#ef5364',borderUpColor:'#20b887',borderDownColor:'#ef5364',
  wickUpColor:'#20b887',wickDownColor:'#ef5364'
 });
 if(typeof ResizeObserver!=='undefined'){
  signalChartResizeObserver=new ResizeObserver(entries=>{for(const entry of entries){if(signalChart)signalChart.applyOptions({width:Math.max(320,Math.floor(entry.contentRect.width))});}});
  signalChartResizeObserver.observe(container);
 }
}
function setSignalChartBars(bars,dataKey=''){
 if(!signalCandleSeries||!Array.isArray(bars)||!bars.length)return;
 const data=bars.map(bar=>({time:Math.floor(Number(bar.time)/1000),open:Number(bar.open),high:Number(bar.high),low:Number(bar.low),close:Number(bar.close)}))
  .filter(bar=>Number.isFinite(bar.time)&&Number.isFinite(bar.open)&&Number.isFinite(bar.high)&&Number.isFinite(bar.low)&&Number.isFinite(bar.close))
  .sort((a,b)=>a.time-b.time);
 if(!data.length)return;
 // Binance pairs have very different price scales. Set precision from the actual market price
 // so low-priced coins do not get rounded to 0.00 on the right-hand axis.
 const referencePrice=data[data.length-1].close;
 const precision=referencePrice>=1000?2:referencePrice>=1?4:referencePrice>=0.01?6:referencePrice>=0.0001?8:10;
 signalCandleSeries.applyOptions({priceFormat:{type:'price',precision,minMove:Math.pow(10,-precision)}});
 signalCandleSeries.setData(data);
 if(!signalChartHasData||dataKey!==signalChartDataKey)signalChart.timeScale().fitContent();
 signalChartHasData=true;signalChartDataKey=dataKey;
}
function clearSignalChartPriceLines(){
 if(signalCandleSeries)signalChartPriceLines.forEach(line=>{try{signalCandleSeries.removePriceLine(line);}catch(e){}});
 signalChartPriceLines=[];
}
function applySignalPlanToChart(plan){
 if(!signalCandleSeries)return;
 clearSignalChartPriceLines();
 if(!plan||!plan.valid)return;
 const levels=[
  {title:'ENTRY',price:plan.limitEntry??plan.entry,color:'#3b82f6'},
  {title:'SL',price:plan.limitStop??plan.stop,color:'#ef4444'},
  {title:'TP1',price:plan.limitTp1??plan.tp1,color:'#22c55e'},
  {title:'TP2',price:plan.limitTp2??plan.tp2,color:'#22c55e'},
  {title:'TP3',price:plan.limitTp3??plan.tp3,color:'#22c55e'}
 ];
 levels.forEach(level=>{
  const price=Number(level.price);if(!(Number.isFinite(price)&&price>0))return;
  signalChartPriceLines.push(signalCandleSeries.createPriceLine({
   price,color:level.color,lineWidth:2,lineStyle:window.LightweightCharts.LineStyle?.Solid??0,
   axisLabelVisible:true,title:level.title
  }));
 });
}
async function loadSignalChartData(){
 const container=$('signal-tradingview-chart');if(!container)return;
 initSignalChart();if(!signalChart||!signalCandleSeries)return;
 const mode=$('analysis-market')?.value||'spot',asset=($('analysis-asset')?.value||'BTCUSDT').trim().toUpperCase(),time=$('analysis-time')?.value||'15m';
 const dataKey=mode+'|'+asset+'|'+time,requestGeneration=++signalChartLoadGeneration;
 if(dataKey!==signalChartDataKey){clearSignalChartPriceLines();signalCandleSeries.setData([]);signalChartHasData=false;signalChartDataKey=dataKey;}
 if(mode==='forex'){container.dataset.feed='unavailable';const note=container.parentElement.querySelector('.live-tv-note');if(note)note.textContent='Forex live candle data is not connected yet. No simulated chart or signal is shown.';return;}
 try{
  const base=mode==='futures'?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
  const response=await fetch(base+'?symbol='+encodeURIComponent(asset)+'&interval='+encodeURIComponent(time)+'&limit=500');
  if(!response.ok)throw Error('Binance returned HTTP '+response.status);
  const rows=await response.json();if(requestGeneration!==signalChartLoadGeneration)return;
  const bars=rows.map(k=>({time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4])}));
  setSignalChartBars(bars,dataKey);container.dataset.feed='ready';
  const note=container.parentElement.querySelector('.live-tv-note');if(note)note.textContent='Chart candles use Binance market data and refresh automatically. Price lines are drawn from the generated signal plan; no exchange orders are placed.';
 }catch(error){
  console.warn('Signal chart data unavailable:',error);
  const note=container.parentElement.querySelector('.live-tv-note');if(note)note.textContent='Could not refresh Binance candles: '+String(error.message).replace(/[<>]/g,'');
 }
}
function signalChartBarsReady(){return signalChartHasData;}

function buildTradePlan(bars,candidate){
 return window.WavePilotEngine?.buildTradePlan?.(bars,candidate)||null;
}
function buildUnifiedTradePlan(report,bars,waveCandidate,higherTimeframeBars=null,market='spot',asset='BTCUSDT',time='15m'){
 const price=Number(report?.price??bars?.[bars.length-1]?.close);
 try{
  const sequential=window.WavePilotSequential?.analyze?.({bars,higherBars:higherTimeframeBars,symbol:asset,timeframe:time,market});
  if(sequential){
   window.WavePilotSequential.lastReport=sequential;
   if(sequential.plan)return {...sequential.plan,sequential,stages:sequential.stages,invalidation:sequential.plan.stop,invalidationLabel:'STRUCTURAL INVALIDATION',strategy:'Sequential Market Analysis',selectorReason:sequential.reason};
   return {valid:false,reasonType:'strategy',reason:sequential.reason,currentPrice:price,sequential,stages:sequential.stages,decision:sequential.decision};
  }
 }catch(error){console.warn('Sequential analysis unavailable:',error);}
 return {valid:false,reasonType:'strategy',reason:'Sequential analysis engine is unavailable. No limit order was generated.',currentPrice:price};
}
function displayMarketPrice(primary,secondary){const price=[primary,secondary].map(Number).find(value=>Number.isFinite(value)&&value>0);return price===undefined?'—':fmt(price);}
function applyStrategyGate(plan,bars,mode,asset,time){
 if(!plan||!plan.valid)return plan;
 const prior=window.WavePilotStrategies?.lastReport;
 const market=mode==='futures'?'futures':'spot';
 const fail=(reason)=>({valid:false,reasonType:'strategy',reason,currentPrice:bars?.[bars.length-1]?.close,invalidation:plan.invalidation,direction:plan.direction});
 if(!prior||prior.market!==market||prior.symbol!==asset||prior.interval!==time)
  return fail('Independent strategy confirmation is missing. Run the Intelligent Strategy Scan for this exact market, pair and timeframe before this Elliott scenario can become eligible.');
 if(Date.now()-Number(prior.scannedAt||0)>5*60*1000)
  return fail('Independent strategy confirmation is stale. Run the Intelligent Strategy Scan again before reviewing this Elliott scenario.');
 const lastTime=Number(bars?.[bars.length-1]?.time);
 if(Number(prior.report?.lastCandleTime)!==lastTime)
  return fail('The market candle has changed since the strategy scan. Refresh the Intelligent Strategy Scan to confirm the latest closed candle.');
 const decision=prior.report?.selector?.decision;
 const wave=prior.report?.strategies?.find(item=>item.id==='elliott-wave');
 const expected=plan.direction==='bullish'?'BUY':'SELL';
 if(decision!==expected||wave?.direction!==plan.direction)
  return fail('The independent selector did not confirm the same Elliott Wave direction. Selector decision: '+(decision||'WAIT')+'. No entry is issued.');
 return plan;
}
function applyStrategyGuard(out,mode,asset,time){
 if(!out)return;
 const prior=window.WavePilotStrategies?.lastReport;
 const market=mode==='futures'?'futures':'spot';
 const notice=document.createElement('div');
 notice.className='notice strategy-guard-notice';
 if(!prior||prior.market!==market||prior.symbol!==asset||prior.interval!==time){
  notice.innerHTML='<b>INDEPENDENT CONFIRMATION REQUIRED · WAIT</b><br>Run the Intelligent Strategy Scan for this exact market, pair and timeframe. Elliott levels remain an unconfirmed scenario and cannot create an entry yet.';
  out.prepend(notice);return;
 }
 const decision=prior.report?.selector?.decision||'WAIT';
 const waveCandidate=prior.report?.strategies?.find(item=>item.id==='elliott-wave');
 const waveDirection=waveCandidate?.direction;
 const fresh=Date.now()-Number(prior.scannedAt||0)<=5*60*1000;
 const sameCandle=Number(prior.report?.lastCandleTime)===Number(out.dataset.lastCandleTime);
 if(!fresh||!sameCandle){
  notice.innerHTML='<b>STRATEGY CHECK EXPIRED · WAIT</b><br>Run the Intelligent Strategy Scan again. Its confirmation must match the latest completed candle.';
 }else if(decision==='WAIT'){
  notice.innerHTML='<b>INTELLIGENT SELECTOR: WAIT · NO TRADE</b><br>The independent strategy scan did not confirm this Elliott Wave setup. Elliott levels are scenarios only, not entries.';
 }else{
  const agrees=(decision==='BUY'&&waveDirection==='bullish')||(decision==='SELL'&&waveDirection==='bearish');
  notice.innerHTML=agrees
   ?'<b>STRATEGY CHECK: '+decision+' · DIRECTION ALIGNED</b><br>The selector and Elliott Wave candidate agree on direction. This remains experimental and unvalidated.'
   :'<b>STRATEGY CHECK: CONFLICT · NO TRADE</b><br>The selector does not confirm the Elliott Wave direction. No entry is issued.';
  if(!agrees)notice.classList.add('strategy-guard-warning');
 }
 out.prepend(notice);
}
window.addEventListener('wavepilot:strategy-report',()=>{scanLiveCandles();});
function renderTradePlan(plan,waitMessage,currentPrice=null){
 const stages=Array.isArray(plan?.stages)?'<div class="sequential-stages"><h4>8-STEP MARKET ANALYSIS</h4>'+plan.stages.map(x=>'<div class="sequential-stage"><span class="stage-number">'+x.number+'</span><div><b>'+x.name+'</b><small>'+x.strategy+' · '+x.result+'</small><p>'+x.detail+'</p></div><em class="stage-status '+String(x.status).toLowerCase().replace(/[^a-z]+/g,'-')+'">'+x.status+'</em></div>').join('')+'</div>':'';
 if(!plan||!plan.valid){
  const price=displayMarketPrice(currentPrice,plan?.currentPrice);
  return '<section class="trade-plan unavailable limit-order-card"><div class="signal-hero"><span class="trade-plan-kicker">WAVEPILOT AI · PENDING ORDER PLANNER</span><h3>LIMIT ORDER</h3><p>NO SAFE DIRECTIONAL ORDER · '+(plan?.decision||'ANALYSIS REQUIRED')+'</p><p>'+String(plan?.reason||'A valid directional setup is not available on the latest closed candles.')+'</p></div><div class="signal-level-grid"><div><small>LIVE PRICE</small><b>'+price+'</b></div></div>'+stages+'<p class="trade-plan-note">No order is placed. The engine will not invent a BUY/SELL direction when structure is unclear.</p></section>';
 }
 const isLong=plan.direction==='bullish';
 const headline=isLong?'BUY LIMIT':'SELL LIMIT';
 return '<section class="trade-plan '+(isLong?'long':'short')+' limit-order-card"><div class="signal-hero"><span class="trade-plan-kicker">WAVEPILOT AI · PENDING ORDER PLAN</span><h3>LIMIT ORDER</h3><p class="limit-order-side">'+headline+(plan.provisional?' · PROVISIONAL — CONFIRM BOS / CHoCH':' · STRUCTURE CONFIRMED')+'</p><p>Entry is planned at the selected pullback zone. This is a proposal only; no exchange order is sent.</p></div><div class="signal-level-grid"><div class="limit-entry-level"><small>LIMIT ENTRY</small><b>'+fmt(plan.limitEntry??plan.entry)+'</b></div><div class="level-stop"><small>STOP LOSS</small><b>'+fmt(plan.limitStop??plan.stop)+'</b></div><div class="level-target"><small>TAKE PROFIT 1</small><b>'+fmt(plan.limitTp1??plan.tp1)+'</b></div><div class="level-target"><small>TAKE PROFIT 2</small><b>'+fmt(plan.limitTp2??plan.tp2)+'</b></div><div class="level-target"><small>TAKE PROFIT 3</small><b>'+fmt(plan.limitTp3??plan.tp3)+'</b></div></div><p class="trade-plan-note">Entry zone: '+(plan.zoneSource||'Market pullback')+' · '+(plan.zone?fmt(plan.zone.low)+' – '+fmt(plan.zone.high):'—')+' · Stop: '+(plan.stopSource||'Structural invalidation')+' · Targets: '+(plan.targetSource||'Confirmed swing levels')+' · Current price '+fmt(plan.currentPrice)+'. '+(plan.provisional?'This is a conditional setup; wait for structural confirmation before considering execution.':'Always verify spread, fees and risk before placing an order.')+'</p>'+stages+'</section>';
}
let alertEnabled=false,alertTimer=null,previousAlertState=null;
function playAlertTone(kind='entry'){
 if(!alertEnabled)return;
 try{const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;const ctx=new Ctx();const notes=kind==='invalid'?[520,390]:[740,980];notes.forEach((hz,i)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='sine';osc.frequency.value=hz;gain.gain.setValueAtTime(.0001,ctx.currentTime+i*.16);gain.gain.exponentialRampToValueAtTime(.16,ctx.currentTime+i*.16+.025);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+i*.16+.2);osc.connect(gain);gain.connect(ctx.destination);osc.start(ctx.currentTime+i*.16);osc.stop(ctx.currentTime+i*.16+.22);});setTimeout(()=>ctx.close(),900);}catch(e){console.warn('Alert sound unavailable',e);}
}
function sendEntryAlert(title,body,kind='entry'){
 playAlertTone(kind);
 if('Notification'in window&&Notification.permission==='granted'){try{new Notification(title,{body,tag:'wavepilot-'+kind});}catch(e){console.warn('Browser notification unavailable',e);}}
 const toast=document.createElement('div');toast.className='alert-toast '+(kind==='invalid'?'invalid':'');toast.innerHTML='<b>'+title+'</b><span>'+body+'</span>';document.body.appendChild(toast);setTimeout(()=>toast.remove(),6500);
}
async function toggleEntryAlerts(){
 const button=$('alert-toggle');
 if(alertEnabled){alertEnabled=false;if(alertTimer)clearInterval(alertTimer);alertTimer=null;button.textContent='🔔 Enable entry alerts';button.setAttribute('aria-pressed','false');button.classList.remove('enabled');if($('alerts-metric'))$('alerts-metric').textContent='0';return;}
 if(!('Notification'in window)){alert('This browser does not support desktop notifications. Sound alerts can still work while this page is open.');}
 else if(Notification.permission==='default'){try{await Notification.requestPermission();}catch(e){}}
 alertEnabled=true;button.textContent='🔔 Alerts ON · Monitoring';button.setAttribute('aria-pressed','true');button.classList.add('enabled');if($('alerts-metric'))$('alerts-metric').textContent='1';playAlertTone('entry');
 sendEntryAlert('WavePilot alerts enabled','Entry monitoring is active while this page remains open.','entry');
 scanLiveCandles();alertTimer=setInterval(()=>{if(!document.hidden)scanLiveCandles();},30000);
}
function updateSignalWidgets(plan,asset,time,mode,reason,currentPrice=null){
 applySignalPlanToChart(plan);
 const currentKey=plan&&plan.valid&&plan.triggerConfirmed?asset+'|'+time+'|'+plan.direction:null;
 if(alertEnabled&&currentKey&&currentKey!==previousAlertState){sendEntryAlert(plan.direction==='bullish'?'BUY ENTRY SETUP READY':'SELL ENTRY SETUP READY',asset+' · '+time+' · Estimated entry '+fmt(plan.entry)+' · SL '+fmt(plan.stop));}
 if(alertEnabled&&previousAlertState&&!currentKey&&plan&&!plan.valid&&plan.reasonType==='invalidation'&&plan.reason){sendEntryAlert('SETUP INVALIDATED',asset+' · '+time+' · '+plan.reason,'invalid');}
 previousAlertState=currentKey;
 const html='<div class="signal-context"><b>'+asset+'</b><span>'+time+' · '+(mode==='futures'?'Binance USDⓈ-M Futures':'Binance Spot')+'</span></div>'+renderTradePlan(plan,reason,currentPrice);
 if(plan&&plan.valid&&plan.triggerConfirmed)window.WavePilotJournal?.trackSignal({symbol:asset,timeframe:time,market:mode,direction:plan.direction,entry:plan.entry,stop:plan.stop,tp1:plan.tp1,tp2:plan.tp2,tp3:plan.tp3});
 const latest=$('signal-card'),history=$('signal-history'),dashboard=$('dashboard-trade-plan');
 if(latest){latest.className='signal-widget';latest.innerHTML=html;}
 if(history){history.className='signal-widget';history.innerHTML=html;}
 if(dashboard){dashboard.className='signal-widget';dashboard.innerHTML=html;}
}
function calculateRisk(){
 const bal=Number($('balance').value),risk=Number($('risk-percent').value),entry=Number($('entry').value),stop=Number($('stop').value);
 if(!(bal>0&&risk>0&&risk<=5&&entry>0&&stop>0&&entry!==stop)){$('risk-output').innerHTML='<span>Please enter valid positive values; risk must be 0.1%–5%.</span>';return;}
 const amount=bal*risk/100,qty=amount/Math.abs(entry-stop);
 $('risk-output').innerHTML='<span>Risk amount</span><strong>$'+fmt(amount)+'</strong><span>Stop distance</span><strong>'+fmt(Math.abs(entry-stop))+'</strong><span>Position quantity</span><strong>'+qty.toFixed(6)+' units</strong><small>Illustrative calculation excluding fees, slippage, leverage, lot sizes and contract specifications. Verify with your exchange before use.</small>';
 $('risk-preview').textContent='$'+fmt(amount);$('risk-preview-pct').textContent=risk.toFixed(2)+'%';$('balance-preview').textContent='$'+fmt(bal);$('risk-metric').textContent=risk.toFixed(1)+'%';
}
function showPage(id){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===id));document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===id));const labels={overview:'Overview',analysis:'Wave Analysis',signals:'Trading Signals','signal-tracker':'Signal Tracker',backtesting:'Performance & Tests','order-planner':'Limit Order Planner',risk:'Risk Manager',plans:'Plans & Billing',settings:'Settings'};$('page-title').textContent=labels[id]||'Overview';if(id==='overview'||id==='signals')setTimeout(resizeTradingViewCharts,150);}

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
  // Exclude stablecoin bases and leveraged-token tickers from directional wave scans.
  const stableBases=new Set(['USDC','BUSD','TUSD','FDUSD','USDP','DAI','USDE','USDS','PYUSD','EUR','EURI','USTC','USDD','FRAX','USDE']);
  const leveragedSuffixes=['UP','DOWN','BULL','BEAR'];
  const eligible=tickers.filter(t=>{
   if(!allowed.has(t.symbol)||!t.symbol.endsWith('USDT'))return false;
   const base=t.symbol.slice(0,-4);
   if(stableBases.has(base)||leveragedSuffixes.some(s=>base.endsWith(s)))return false;
   return Number(t.quoteVolume)>=1000000;
  });
  const chosen=eligible.sort((a,b)=>Number(b.quoteVolume)-Number(a.quoteVolume)).slice(0,limit);
  const filteredCount=tickers.filter(t=>allowed.has(t.symbol)&&t.symbol.endsWith('USDT')).length-chosen.length;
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
    const bars=raw.filter(k=>Number(k[6])<Date.now()).map(k=>({time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
    const analysis=window.WavePilotEngine.analyze(bars,{style:$('analysis-style')?.value||'conservative'});
    if(analysis.candidate)found.push({symbol,direction:analysis.candidate.direction,quality:analysis.candidate.fibQuality||{grade:'C',passed:0,total:3},fib:analysis.candidate.fib,score:analysis.candidate.qualityScore,depth:analysis.candidate.pivotDepth,price:bars[bars.length-1].close,volume:Number(chosen[i].quoteVolume)});
   }catch(e){errors.push(symbol+' ('+e.message+')');}
   results.innerHTML='<p>Completed '+(i+1)+' / '+chosen.length+' pairs. Valid candidates: '+found.length+'</p>';
   await wait(120);
  }
  found.sort((a,b)=>(b.score||0)-(a.score||0)||b.volume-a.volume);
  status.textContent='Scan complete · '+chosen.length+' eligible pairs checked · '+found.length+' candidate(s) · '+errors.length+' data error(s) · '+Math.max(0,filteredCount)+' pair(s) filtered (stablecoin/leveraged/low volume).';
  if(found.length){
   results.className='';results.innerHTML='<h3>Potential Elliott Wave candidates</h3><p>Ranked by heuristic structure score and 24-hour quote volume. Scores are rankings, not probabilities or trade recommendations.</p><div class="auto-scan-table"><div class="auto-scan-row auto-scan-head"><span>Pair</span><span>Direction</span><span>Fib / score</span><span>Last price</span></div>'+found.map(x=>'<div class="auto-scan-row"><b>'+x.symbol+'</b><span>'+x.direction.toUpperCase()+'</span><span><b class="quality-grade grade-'+x.quality.grade.toLowerCase()+'">'+x.quality.grade+'</b> <small>'+x.quality.passed+'/3 · '+x.score+'/100 · depth '+x.depth+'</small></span><span>'+fmt(x.price)+'</span></div>').join('')+'</div><p class="quality-legend">A: 3/3 preferred Fibonacci ranges · B: 2/3 · C: 0–1/3. These ranges are configurable heuristics, not universal Elliott Wave rules.</p>';
  }else{results.className='empty-state';results.textContent='No valid five-wave candidates found among the '+chosen.length+' scanned pairs. This is a valid result; no forced signal was generated.';}
  if(errors.length)results.innerHTML+='<p class="scan-errors">Data errors: '+errors.slice(0,8).join(', ')+(errors.length>8?' and '+(errors.length-8)+' more':'')+'</p>';
 }catch(e){status.textContent='Automatic scan stopped: '+e.message;results.className='empty-state';results.textContent='Could not complete the scan. Check the connection and try again.';}
 finally{autoScanRunning=false;run.disabled=false;}
}

function renderWaveComparison(comparison,candidates=[]){
 const card=(label,item)=>{
  if(!item)return '<article class="comparison-card unavailable"><h4>'+label+'</h4><b>No valid count found</b><p>No confirmed six-pivot impulse passed all four core Elliott rules at the available degrees.</p></article>';
  const pts=item.points;
  return '<article class="comparison-card '+label.toLowerCase()+'"><h4>'+label+' scenario</h4>'+
   '<div class="comparison-score">Core rules: '+item.structuralChecksPassed+'/'+item.structuralChecksTotal+' <small>structural checks only · not a probability</small></div>'+
   '<p>Pivot sensitivity: <b>'+item.pivotDepth+'</b> · Wave 5 pivot age: <b>'+item.pivotAge+' candles</b></p>'+
   '<p>Structure score: <b>'+item.qualityScore+'/100</b> <small>heuristic ranking, not confidence</small></p>'+
   '<p>Latest Wave 5: <b>'+fmt(pts[5].price)+'</b></p>'+
   '<p>Fibonacci quality: <b class="quality-grade grade-'+(item.fibQuality?.grade||'C').toLowerCase()+'">'+(item.fibQuality?.grade||'C')+'</b> · '+(item.fibQuality?.passed??0)+'/3 preferred ranges</p>'+
   '<p>W2 retracement: '+(item.fib.wave2Retracement*100).toFixed(1)+'% · W3/W1: '+item.fib.wave3Extension.toFixed(2)+'× · W5/W1: '+item.fib.wave5Extension.toFixed(2)+'×</p>'+
   '<p>W4 retracement: '+(item.fib.wave4Retracement*100).toFixed(1)+'%</p></article>';
 };
 const alternatives=(candidates||[]).slice(0,6);
 const rows=alternatives.map((item,i)=>'<tr><td>'+(i+1)+'</td><td>'+item.direction.toUpperCase()+'</td><td>'+item.pivotDepth+'</td><td>'+item.fibQuality.grade+'</td><td>'+item.qualityScore+'/100</td><td>'+item.pivotAge+'</td></tr>').join('');
 return '<section class="wave-comparison"><h3>Bullish vs Bearish alternative counts</h3><p>Both directions are evaluated independently across multiple confirmed pivot depths. A missing count means no candidate passed the implemented impulse rules.</p><div class="comparison-grid">'+card('Bullish',comparison?.bullish)+card('Bearish',comparison?.bearish)+'</div>'+
  (rows?'<h4>Ranked alternative structures</h4><div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>#</th><th>Direction</th><th>Depth</th><th>Fib</th><th>Structure score</th><th>Age</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'')+
  '<p class="comparison-note">Structure scores rank heuristic features; they are not probabilities. Fibonacci grades are preference filters, not universal Elliott Wave laws or validated trade signals.</p></section>';
}
function renderWaveMap(bars,candidate,correction){
 if(!candidate||!bars?.length)return '';
 const width=1000,height=470,left=64,right=18,top=24,priceBottom=245,volumeTop=260,volumeBottom=300,rsiTop=322,rsiBottom=376,macdTop=397,macdBottom=450;
 const start=Math.max(0,bars.length-130),visible=bars.slice(start),n=visible.length;
 const highs=visible.map(b=>b.high),lows=visible.map(b=>b.low),min=Math.min(...lows),max=Math.max(...highs),range=max-min||1;
 const maxVol=Math.max(...visible.map(b=>b.volume||0),1),step=(width-left-right)/Math.max(1,n),bodyW=Math.max(2,Math.min(8,step*.62));
 const x=i=>left+(i+.5)*step,y=p=>top+((max-p)/range)*(priceBottom-top),vy=v=>volumeBottom-(v/maxVol)*(volumeBottom-volumeTop);
 const linePoints=visible.map((b,i)=>x(i).toFixed(1)+','+y(b.close).toFixed(1)).join(' ');
 const candles=visible.map((b,i)=>{const up=b.close>=b.open,color=up?'#20c997':'#f16d7a',cx=x(i),yo=y(Math.max(b.open,b.close)),yc=y(Math.min(b.open,b.close)),bh=Math.max(1.5,yc-yo);return '<g><title>'+new Date(b.time).toLocaleString()+' | O '+fmt(b.open)+' H '+fmt(b.high)+' L '+fmt(b.low)+' C '+fmt(b.close)+'</title><line x1="'+cx.toFixed(1)+'" y1="'+y(b.high).toFixed(1)+'" x2="'+cx.toFixed(1)+'" y2="'+y(b.low).toFixed(1)+'" stroke="'+color+'" stroke-width="1.3"/><rect x="'+(cx-bodyW/2).toFixed(1)+'" y="'+yo.toFixed(1)+'" width="'+bodyW.toFixed(1)+'" height="'+bh.toFixed(1)+'" rx=".6" fill="'+color+'"/></g>';}).join('');
 const volumes=visible.map((b,i)=>{const up=b.close>=b.open,color=up?'#20c997':'#f16d7a',h=Math.max(1,volumeBottom-vy(b.volume||0));return '<rect x="'+(x(i)-bodyW/2).toFixed(1)+'" y="'+vy(b.volume||0).toFixed(1)+'" width="'+bodyW.toFixed(1)+'" height="'+h.toFixed(1)+'" fill="'+color+'" opacity=".48"/>';}).join('');
 const grid=[0,1,2,3,4].map(i=>{const gy=top+i*(priceBottom-top)/4,price=max-i*range/4;return '<line x1="'+left+'" y1="'+gy.toFixed(1)+'" x2="'+(width-right)+'" y2="'+gy.toFixed(1)+'" stroke="#26364e" stroke-dasharray="3 6"/><text x="'+(left-9)+'" y="'+(gy+4).toFixed(1)+'" fill="#8192ad" font-size="10" text-anchor="end">'+fmt(price)+'</text>';}).join('');
 const closes=bars.map(b=>b.close),ema=(values,period)=>{const k=2/(period+1),out=[];let prev=values[0];values.forEach((v,i)=>{prev=i===0?v:v*k+prev*(1-k);out.push(prev);});return out;};
 const sma=(values,period)=>values.map((v,i)=>i+1<period?null:values.slice(i+1-period,i+1).reduce((a,b)=>a+b,0)/period);
 const ma=sma(closes,20).slice(start),maPath=ma.map((v,i)=>v==null?null:x(i)+','+y(v)).filter(Boolean).join(' ');
 const fibStart=candidate.points[0].price,fibEnd=candidate.points[5].price,fibRatios=[.236,.382,.5,.618,.786];
 const fibLines=fibRatios.map(r=>{const price=fibEnd+(fibStart-fibEnd)*r,yy=y(price);return '<g><line x1="'+left+'" y1="'+yy.toFixed(1)+'" x2="'+(width-right)+'" y2="'+yy.toFixed(1)+'" stroke="#b59aff" stroke-dasharray="5 5" opacity=".7"/><text x="'+(width-right-3)+'" y="'+(yy-4).toFixed(1)+'" fill="#c6b2ff" font-size="9" text-anchor="end">'+(r*100).toFixed(1)+'% · '+fmt(price)+'</text></g>';}).join('');
 const rsiVals=[];for(let i=0;i<closes.length;i++){if(i<14){rsiVals.push(null);continue;}let gain=0,loss=0;for(let j=i-13;j<=i;j++){const d=closes[j]-closes[j-1];if(d>0)gain+=d;else loss-=d;}const rs=loss===0?100:gain/Math.max(loss,1e-12);rsiVals.push(100-100/(1+rs));}
 const rsi=rsiVals.slice(start),rsiY=v=>rsiBottom-(v/100)*(rsiBottom-rsiTop),rsiPath=rsi.map((v,i)=>v==null?null:x(i)+','+rsiY(v)).filter(Boolean).join(' ');
 const macdAll=ema(closes,12).map((v,i)=>v-ema(closes,26)[i]),signalAll=ema(macdAll,9),macd=macdAll.slice(start),signal=signalAll.slice(start),maxMacd=Math.max(...macd.map((v,i)=>Math.max(Math.abs(v),Math.abs(signal[i]))),1e-9),my=v=>macdBottom/2-(v/maxMacd)*(macdBottom-macdTop)/2;
 const macdPath=macd.map((v,i)=>x(i)+','+my(v)).join(' '),signalPath=signal.map((v,i)=>x(i)+','+my(v)).join(' ');
 const names=['Origin','1','2','3','4','5'];
 const waveLabels=candidate.points.filter(p=>p.index>=start).map(p=>{const i=p.index-start,idx=candidate.points.indexOf(p);return '<g><circle cx="'+x(i).toFixed(1)+'" cy="'+y(p.price).toFixed(1)+'" r="5" fill="#2dd4a0" stroke="#08111e" stroke-width="2"/><text x="'+x(i).toFixed(1)+'" y="'+(y(p.price)+(idx%2?20:-12)).toFixed(1)+'" text-anchor="middle" fill="#2dd4a0" font-size="13" font-weight="700">'+(names[idx]||idx)+'</text></g>';}).join('');
 const abc=correction?.points?.filter(p=>p.index>=start).map(p=>{const idx=correction.points.indexOf(p),i=p.index-start;return '<g><circle cx="'+x(i).toFixed(1)+'" cy="'+y(p.price).toFixed(1)+'" r="5" fill="#fbbf24" stroke="#08111e" stroke-width="2"/><text x="'+x(i).toFixed(1)+'" y="'+(y(p.price)+(idx%2?22:-13)).toFixed(1)+'" text-anchor="middle" fill="#fbbf24" font-size="13" font-weight="700">'+['A','B','C'][idx]+'</text></g>';}).join('')||'';
 const last=visible[visible.length-1],lastY=y(last.close);
 return '<section class="wave-map"><div class="wave-map-head"><div><h3>Elliott Wave · Technical Analysis</h3><p>Latest '+n+' candles · Hover over candles for OHLC · Drag to move and scroll to zoom.</p></div><span>BINANCE MARKET DATA</span></div><div class="wave-map-toolbar"><div class="wave-map-modes"><button type="button" data-wave-mode="candles" class="active">Candles</button><button type="button" data-wave-mode="line">Line</button></div><div class="wave-map-tools"><button type="button" data-wave-zoom="out">−</button><button type="button" data-wave-zoom="in">+</button><button type="button" data-wave-zoom="reset">Reset</button></div></div><div class="wave-indicators"><button type="button" data-wave-indicator="ma">MA 20</button><button type="button" data-wave-indicator="rsi">RSI 14</button><button type="button" data-wave-indicator="macd">MACD</button><button type="button" data-wave-indicator="fib">Fibonacci</button></div><div class="wave-map-scroll" data-wave-viewport><svg viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Technical analysis chart with candles, volume, moving average, RSI, MACD and Fibonacci levels"><rect width="'+width+'" height="'+height+'" rx="8" fill="#0a1321"/>'+grid+'<g data-wave-indicator-layer="fib" style="display:none">'+fibLines+'</g><line x1="'+left+'" y1="'+lastY.toFixed(1)+'" x2="'+(width-right)+'" y2="'+lastY.toFixed(1)+'" stroke="#7ea6d9" stroke-dasharray="4 4" opacity=".75"/><g>'+volumes+'</g><g data-wave-series="candles">'+candles+'</g><g data-wave-series="line" style="display:none"><polyline points="'+linePoints+'" fill="none" stroke="#62a8ff" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></g><g data-wave-indicator-layer="ma" style="display:none"><polyline points="'+maPath+'" fill="none" stroke="#f6c453" stroke-width="2"/></g><g data-wave-labels>'+waveLabels+abc+'</g><text x="'+(width-right)+'" y="'+(lastY-7).toFixed(1)+'" fill="#a9c9f4" font-size="10" text-anchor="end">'+fmt(last.close)+'</text><line x1="'+left+'" y1="'+volumeTop+'" x2="'+(width-right)+'" y2="'+volumeTop+'" stroke="#26364e"/><g data-wave-indicator-layer="rsi" style="display:none"><rect x="'+left+'" y="'+rsiTop+'" width="'+(width-left-right)+'" height="'+(rsiBottom-rsiTop)+'" fill="#14243a" opacity=".55"/><line x1="'+left+'" y1="'+rsiY(70)+'" x2="'+(width-right)+'" y2="'+rsiY(70)+'" stroke="#d49c63" stroke-dasharray="4 4"/><line x1="'+left+'" y1="'+rsiY(30)+'" x2="'+(width-right)+'" y2="'+rsiY(30)+'" stroke="#d49c63" stroke-dasharray="4 4"/><polyline points="'+rsiPath+'" fill="none" stroke="#b69cff" stroke-width="1.8"/><text x="8" y="'+(rsiTop+12)+'" fill="#b69cff" font-size="10">RSI 14</text></g><g data-wave-indicator-layer="macd" style="display:none"><rect x="'+left+'" y="'+macdTop+'" width="'+(width-left-right)+'" height="'+(macdBottom-macdTop)+'" fill="#14243a" opacity=".55"/><line x1="'+left+'" y1="'+my(0)+'" x2="'+(width-right)+'" y2="'+my(0)+'" stroke="#64748b" stroke-dasharray="3 4"/><polyline points="'+macdPath+'" fill="none" stroke="#5bb7ff" stroke-width="1.7"/><polyline points="'+signalPath+'" fill="none" stroke="#f5b85c" stroke-width="1.5"/><text x="8" y="'+(macdTop+12)+'" fill="#8ecbff" font-size="10">MACD 12,26,9</text></g></svg></div><div class="wave-map-legend"><span><i class="wave-dot motive"></i> Elliott waves</span><span><i class="wave-dot correction"></i> ABC correction</span><span><i class="wave-dot volume"></i> Volume</span><span><i class="wave-dot ma"></i> MA 20</span></div></section>';
}
function initWaveMapControls(root){
 const viewport=root.querySelector('[data-wave-viewport]');if(!viewport||viewport.dataset.ready)return;
 const svg=viewport.querySelector('svg');if(!svg)return;viewport.dataset.ready='1';
 let scale=1,tx=0,ty=0,drag=null,pointers=new Map(),pinchStart=null;
 const apply=()=>{svg.style.transform='translate('+tx+'px,'+ty+'px) scale('+scale+')';};
 const zoom=(factor,cx=viewport.clientWidth/2,cy=viewport.clientHeight/2)=>{
  const next=Math.max(1,Math.min(5,scale*factor));const ratio=next/scale;
  tx=cx-(cx-tx)*ratio;ty=cy-(cy-ty)*ratio;scale=next;apply();
 };
 root.querySelectorAll('[data-wave-indicator]').forEach(btn=>btn.addEventListener('click',()=>{
  const key=btn.dataset.waveIndicator,layer=svg.querySelector('[data-wave-indicator-layer="'+key+'"]');
  if(!layer)return;const active=btn.classList.toggle('active');layer.style.display=active?'':'none';
 }));
 root.querySelectorAll('[data-wave-mode]').forEach(btn=>btn.addEventListener('click',()=>{
  const mode=btn.dataset.waveMode;root.querySelectorAll('[data-wave-mode]').forEach(b=>b.classList.toggle('active',b===btn));
  const candle=svg.querySelector('[data-wave-series="candles"]'),line=svg.querySelector('[data-wave-series="line"]');
  if(candle)candle.style.display=mode==='candles'?'':'none';if(line)line.style.display=mode==='line'?'':'none';
 }));
 root.querySelectorAll('[data-wave-zoom]').forEach(btn=>btn.addEventListener('click',()=>{
  const v=btn.dataset.waveZoom;if(v==='reset'){scale=1;tx=0;ty=0;apply();}else zoom(v==='in'?1.25:0.8);
 }));
 viewport.addEventListener('wheel',e=>{e.preventDefault();const r=viewport.getBoundingClientRect();zoom(e.deltaY<0?1.12:0.89,e.clientX-r.left,e.clientY-r.top);},{passive:false});
 viewport.addEventListener('pointerdown',e=>{
  viewport.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1)drag={x:e.clientX,y:e.clientY,tx,ty};
  if(pointers.size===2){const p=[...pointers.values()];pinchStart={distance:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),scale};drag=null;}
 });
 viewport.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2&&pinchStart){const p=[...pointers.values()],d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);const mid={x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2},r=viewport.getBoundingClientRect();scale=Math.max(1,Math.min(5,pinchStart.scale*d/Math.max(1,pinchStart.distance)));const local={x:mid.x-r.left,y:mid.y-r.top};apply();return;}
  if(drag&&pointers.size===1){tx=drag.tx+e.clientX-drag.x;ty=drag.ty+e.clientY-drag.y;apply();}
 });
 const end=e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinchStart=null;if(!pointers.size)drag=null;};
 viewport.addEventListener('pointerup',end);viewport.addEventListener('pointercancel',end);
}
async function scanLiveCandles(){
 const mode=$('analysis-market').value,asset=$('analysis-asset').value,time=$('analysis-time').value,out=$('wave-live-result'),summary=$('analysis-result');
 if(mode==='forex'){out.className='panel empty-state';out.textContent='Forex pair selected: '+asset+'. Chart preview is available through TradingView, but live OHLC scanning needs a licensed Forex data provider and a secure server-side API connection. No simulated Forex signal will be shown.';summary.className='panel';summary.textContent='Forex data adapter is prepared as the next integration step. Do not treat chart display as a live scanner feed.';return;}
 out.className='panel empty-state';out.textContent='Fetching recent '+(mode==='futures'?'Binance USDⓈ-M Futures':'Binance Spot')+' candles…';
 try{
  const base=mode==='futures'?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
  const url=base+'?symbol='+encodeURIComponent(asset)+'&interval='+encodeURIComponent(time)+'&limit=500';
  const response=await fetch(url);if(!response.ok)throw Error('Market data service returned HTTP '+response.status);
  const raw=await response.json(),now=Date.now(),bars=raw.filter(k=>Number(k[6])<now).map(k=>({time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));out.dataset.lastCandleTime=String(bars[bars.length-1]?.time||'');
  // Fetch a higher timeframe independently; if unavailable, keep the primary scan usable and disclose the missing context.
  const higherMap={'1m':'5m','3m':'15m','5m':'30m','15m':'1h','30m':'2h','1h':'4h','2h':'1d','4h':'1d','6h':'1d','8h':'1d','12h':'1d','1d':'1w','3d':'1w','1w':'1M'};
  let higherTimeframeBars=null,higherTimeframeInterval=higherMap[time]||null,higherTimeframeError=null;
  if(higherTimeframeInterval){
   try{
    const hResponse=await fetch(base+'?symbol='+encodeURIComponent(asset)+'&interval='+encodeURIComponent(higherTimeframeInterval)+'&limit=300');
    if(!hResponse.ok)throw Error('HTTP '+hResponse.status);
    const hRows=await hResponse.json();
    higherTimeframeBars=hRows.filter(k=>Number(k[6])<Date.now()).map(k=>({time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
    if(higherTimeframeBars.length<100)throw Error('Not enough closed higher-timeframe candles');
   }catch(hError){higherTimeframeBars=null;higherTimeframeError=hError.message;console.warn('Higher-timeframe context unavailable:',hError);}
  }
  let livePrice=null;const tickerUrls=mode==='futures'?['https://fapi.binance.com/fapi/v1/ticker/price?symbol='+encodeURIComponent(asset),'https://fapi.binance.com/fapi/v1/premiumIndex?symbol='+encodeURIComponent(asset)]:['https://api.binance.com/api/v3/ticker/price?symbol='+encodeURIComponent(asset),'https://api.binance.com/api/v3/ticker/24hr?symbol='+encodeURIComponent(asset)];for(const tickerUrl of tickerUrls){try{const tickerResponse=await fetch(tickerUrl);if(!tickerResponse.ok)continue;const ticker=await tickerResponse.json();const parsed=Number(ticker.price??ticker.markPrice??ticker.lastPrice);if(Number.isFinite(parsed)&&parsed>0){livePrice=parsed;break;}}catch(tickerError){console.warn('Market ticker endpoint unavailable:',tickerError);}}if(!(Number.isFinite(Number(livePrice))&&Number(livePrice)>0)){const candleClose=Number(bars[bars.length-1]?.close);livePrice=Number.isFinite(candleClose)&&candleClose>0?candleClose:null;}const analysisStyle=$('analysis-style')?.value||'conservative';const result=window.WavePilotEngine.analyze(bars,{style:analysisStyle,higherTimeframeBars}),candidate=result.candidate;const strategyReport=window.WavePilotStrategies?.analyze?.(bars,result)||null;const strategyMarket=mode==='futures'?'futures':'spot';if(strategyReport)window.WavePilotStrategies.lastReport={report:strategyReport,market:strategyMarket,symbol:asset,interval:time,scannedAt:Date.now()};const unifiedPlan=buildUnifiedTradePlan(strategyReport,bars,candidate,higherTimeframeBars,mode,asset,time);const comparisonHtml=renderWaveComparison(result.comparison,result.candidates);
  summary.className='panel';summary.innerHTML='<div class="analysis-result"><h3>'+asset+' · '+time+' · Binance '+(mode==='futures'?'USDⓈ-M Futures':'Spot')+'</h3><p>Market candles loaded: '+result.barCount+' · Confirmed swing pivots: '+result.pivotCount+' · Last candle: '+new Date(result.updatedAt).toLocaleString()+'</p><p>Data source: Binance public '+(mode==='futures'?'USDⓈ-M Futures':'Spot')+' candles. Only completed candles are used; the still-forming candle is excluded.</p><p>Higher-timeframe context: '+(result.multiTimeframe?(result.multiTimeframe.bullish.trend.toUpperCase()+' on '+higherTimeframeInterval+' · '+(candidate?(candidate.higherTimeframe.aligned?'aligned with this count':candidate.higherTimeframe.conflict?'conflicts with this count':'mixed / neutral'):'context checked')):(higherTimeframeError?'unavailable ('+higherTimeframeError+')':'not configured for this interval'))+'.</p></div>';
  if(!candidate){const reason='No valid five-wave Elliott count was found. The unified strategy selector is checking the other independent strategies.';updateSignalWidgets(unifiedPlan,asset,time,mode,unifiedPlan?.valid?null:reason,livePrice);out.className='panel';out.innerHTML=renderTradePlan(unifiedPlan,reason,livePrice)+comparisonHtml+'<div class="empty-state"><b>No valid overall five-wave Elliott candidate found.</b><br>The strongest independent strategy setup may still be considered by the unified selector. If confluence is weak or conflicting, the result remains WAIT.</div>';return;}
  const correction=result.correction,p=candidate.points,f=candidate.fib;const waveMapHtml=renderWaveMap(bars,candidate,correction);const tradePlan=unifiedPlan;updateSignalWidgets(tradePlan,asset,time,mode,tradePlan?.valid?null:strategyReport?.selector?.reason,livePrice);
  const correctionLabels=correction?.pattern==='contracting-triangle'?['A','B','C','D','E']:['A','B','C'];
  const correctionHtml=correction?'<h4>Correction pattern · '+(correction.pattern||'forming')+'</h4><p>'+correction.note+'</p>'+(correction.points.length?'<div class="wave-result-grid">'+correction.points.map((x,i)=>'<div class="wave-point"><small>Wave '+(correctionLabels[i]||i+1)+'</small><b>'+fmt(x.price)+'</b></div>').join('')+'</div>':'')+(correction.pattern==='contracting-triangle'?'<p>Upper boundary contracting: '+(correction.rules.upperBoundaryContracting?'Passed':'Not passed')+' · Lower boundary rising: '+(correction.rules.lowerBoundaryRising?'Passed':'Not passed')+'</p>':'<ul><li>Wave B stays within Wave 5 extreme: '+(correction.rules.bWithinWave5?'Passed':'Not passed')+'</li><li>Wave C extends beyond Wave A: '+(correction.rules.cBeyondA?'Passed':'Not passed')+'</li><li>Wave B retracement: '+(Number.isFinite(correction.rules.bRetracement)?(correction.rules.bRetracement*100).toFixed(1)+'%':'—')+'</li></ul>')+'<p><small>Correction patterns are simplified candidates and require manual Elliott Wave review.</small></p>':'';
  out.className='panel';out.innerHTML=renderTradePlan(tradePlan,null,livePrice)+comparisonHtml+waveMapHtml+'<div class="analysis-result"><h3>'+candidate.direction.toUpperCase()+' five-wave candidate</h3><p>Multi-scale Elliott Wave Engine v'+(result.version||'3')+' · Structural checks: '+(candidate.structuralChecksPassed??4)+'/'+(candidate.structuralChecksTotal??4)+' · Style '+result.analysisStyle.toUpperCase()+' · Pivot depth '+candidate.pivotDepth+' · Heuristic structure score '+candidate.qualityScore+'/100 · Pivot age '+candidate.pivotAge+' candles. Score is not a probability or a confirmed wave count.</p><div class="wave-result-grid">'+p.map((x,i)=>'<div class="wave-point"><small>'+(i===0?'Origin':'Wave '+i)+'</small><b>'+fmt(x.price)+'</b></div>').join('')+'</div><h4>Fibonacci measurements</h4><p>Heuristic quality grade: <b class="quality-grade grade-'+(candidate.fibQuality?.grade||'C').toLowerCase()+'">'+(candidate.fibQuality?.grade||'C')+'</b> · '+(candidate.fibQuality?.passed??0)+'/3 preferred ranges matched.</p><ul><li>Wave 2 retracement: '+(f.wave2Retracement*100).toFixed(1)+'% · preferred 38.2%–78.6%: '+(candidate.fibQuality?.checks?.wave2Preferred?'Yes':'No')+'</li><li>Wave 3 / Wave 1: '+f.wave3Extension.toFixed(2)+'× · preferred 1.618×–2.618×: '+(candidate.fibQuality?.checks?.wave3Preferred?'Yes':'No')+'</li><li>Wave 4 retracement: '+(f.wave4Retracement*100).toFixed(1)+'% · preferred 23.6%–50%: '+(candidate.fibQuality?.checks?.wave4Preferred?'Yes':'No')+'</li></ul><h4>Rule checks</h4><ul><li>Wave 2 does not retrace beyond origin: '+(candidate.rules.wave2WithinStart?'Passed':'Failed')+'</li><li>Wave 3 is not the shortest motive wave: '+(candidate.rules.wave3NotShortest?'Passed':'Failed')+'</li><li>Wave 4 overlap check: '+(candidate.rules.noWave4Overlap?'Passed':'Failed')+'</li><li>Wave 5 extends beyond Wave 3: '+(candidate.rules.wave5ExtendsWave3?'Passed':'Failed')+'</li></ul>'+correctionHtml+'<p><b>Important:</b> Preliminary pivot-based analysis only. A passing checklist is not a probability of success or a confirmed wave count. Trade levels are rule-based educational estimates, not validated signals.</p></div>';
  initWaveMapControls(out);
 }catch(error){out.className='panel empty-state';out.textContent='Could not retrieve or analyze candles: '+error.message+'. Check your connection or try another symbol/timeframe.';}
}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.goto)));
$('dashboard-trade-scan').addEventListener('click',()=>{showPage('signals');scanLiveCandles();});
$('alert-toggle').addEventListener('click',toggleEntryAlerts);$('refresh').addEventListener('click',loadTradingView);$('asset').addEventListener('change',()=>{const pair=$('asset').value.trim().toUpperCase(),allowed=currentAssets();if(!allowed.includes(pair)){$('asset').value=allowed[0]||'';return;}$('asset').value=pair;$('analysis-asset').value=pair;loadTradingView();});$('asset').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('asset').blur();}});$('timeframe').addEventListener('change',loadTradingView);
$('market-type').addEventListener('change',()=>{syncMarketSelectors();loadTradingView();});
$('analysis-market').addEventListener('change',()=>{const mode=$('analysis-market').value;$('market-type').value=mode;syncMarketSelectors();$('analysis-market').value=mode;loadTradingView();loadSignalChartData();});
$('analysis-asset').addEventListener('change',()=>{const pair=$('analysis-asset').value.trim().toUpperCase(),allowed=currentAssets();if(!allowed.includes(pair)){$('analysis-asset').value=allowed[0]||'';return;}$('analysis-asset').value=pair;$('asset').value=pair;loadTradingView();loadSignalChartData();});$('analysis-asset').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('analysis-asset').blur();}});
$('analysis-time').addEventListener('change',()=>{$('timeframe').value=$('analysis-time').value;loadTradingView();loadSignalChartData();});
$('analyze-btn').addEventListener('click',()=>{showPage('analysis');scanLiveCandles();});
$('analysis-run').addEventListener('click',scanLiveCandles);$('auto-scan-run').addEventListener('click',runAutomaticScan);$('calculate').addEventListener('click',calculateRisk);
window.addEventListener('resize',resizeTradingViewCharts);
syncMarketSelectors();loadExchangeSymbols();loadTradingView();initSignalChart();loadSignalChartData();signalChartRefreshTimer=setInterval(loadSignalChartData,30000);calculateRisk();
