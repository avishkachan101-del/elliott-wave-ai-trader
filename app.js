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

function syncAnalysisSelectors(){if($('analysis-market')){$('analysis-market').value=marketMode();$('analysis-market')._refreshChoicePicker?.();}setOptions($('analysis-asset'),currentAssets(),selectedAsset());setOptions($('analysis-time'),intervals,selectedTime());$('analysis-time')._refreshChoicePicker?.();}
function currentAssets(){const mode=marketMode();if(mode==='forex')return forexPairs;if(mode==='futures')return futureSymbols.length?futureSymbols:['BTCUSDT'];return spotSymbols.length?spotSymbols:['BTCUSDT'];}
function syncMarketSelectors(){setOptions($('asset'),currentAssets(), 'BTCUSDT');syncAnalysisSelectors();}
async function loadExchangeSymbols(){
 try{const [s,f]=await Promise.all([fetch('https://api.binance.com/api/v3/exchangeInfo').then(r=>{if(!r.ok)throw Error('Spot exchange info HTTP '+r.status);return r.json()}),fetch('https://fapi.binance.com/fapi/v1/exchangeInfo').then(r=>{if(!r.ok)throw Error('Futures exchange info HTTP '+r.status);return r.json()})]);
 spotSymbols=s.symbols.filter(x=>x.status==='TRADING'&&x.isSpotTradingAllowed).map(x=>x.symbol).sort();
 futureSymbols=f.symbols.filter(x=>x.status==='TRADING'&&x.contractType==='PERPETUAL').map(x=>x.symbol).sort();
 syncMarketSelectors();loadTradingView();
 }catch(e){console.warn('Could not refresh Binance instrument list:',e);syncMarketSelectors();}
}


function initChoicePicker(selectId,title){
 const select=$(selectId);if(!select||select.dataset.choicePickerReady)return;
 const host=select.closest('.market-control-box,.control-box');if(!host)return;
 select.dataset.choicePickerReady='1';select.classList.add('picker-native-select');
 const trigger=document.createElement('button');trigger.type='button';trigger.className='pair-picker-trigger';trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');trigger.dataset.pickerTrigger=selectId;
 const menu=document.createElement('div');menu.className='pair-picker-menu choice-picker-menu';
 menu.innerHTML='<div class="pair-picker-heading"><strong></strong><span class="pair-picker-count"></span></div><div class="pair-picker-list" role="listbox"></div>';
 menu.querySelector('.pair-picker-heading strong').textContent='SELECT '+title;
 const list=menu.querySelector('.pair-picker-list'),count=menu.querySelector('.pair-picker-count');
 function update(){const option=select.options[select.selectedIndex];trigger.textContent=option?option.textContent:select.value;list.querySelectorAll('.pair-picker-option').forEach(item=>{const active=item.dataset.value===select.value;item.classList.toggle('selected',active);item.setAttribute('aria-selected',String(active));});}select._refreshChoicePicker=update;
 function render(){const options=[...select.options];count.textContent=options.length+' OPTIONS';list.replaceChildren();const fragment=document.createDocumentFragment();options.forEach(option=>{const item=document.createElement('button');item.type='button';item.className='pair-picker-option';item.dataset.value=option.value;item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.value===select.value));if(option.value===select.value)item.classList.add('selected');const name=document.createElement('span');name.className='pair-picker-symbol';name.textContent=option.textContent;const kind=document.createElement('span');kind.className='pair-picker-kind';kind.textContent=option.value===select.value?'SELECTED':'CHOOSE';item.append(name,kind);item.addEventListener('click',()=>{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));update();close();});fragment.appendChild(item);});list.appendChild(fragment);}
 function close(){menu.classList.remove('open');trigger.setAttribute('aria-expanded','false');}
 function open(){document.querySelectorAll('.pair-picker-menu.open').forEach(other=>{if(other!==menu){other.classList.remove('open');const owner=other.parentElement?.querySelector('[data-picker-trigger],input[aria-haspopup="listbox"]');if(owner)owner.setAttribute('aria-expanded','false');}});render();menu.classList.add('open');trigger.setAttribute('aria-expanded','true');}
 trigger.addEventListener('click',()=>menu.classList.contains('open')?close():open());
 trigger.addEventListener('keydown',e=>{if(e.key==='Escape')close();if(e.key==='ArrowDown'){e.preventDefault();open();}});
 select.addEventListener('change',update);
 host.insertBefore(trigger,select);host.appendChild(menu);update();
 document.addEventListener('click',e=>{if(!host.contains(e.target))close();});
}

function initCoinPairPicker(inputId,peerId){
 const input=$(inputId),peer=$(peerId);if(!input||input.dataset.pairPickerReady)return;
 const host=input.closest('.market-control-box,.control-box');if(!host)return;
 input.dataset.pairPickerReady='1';host.classList.add('pair-picker-host');
 const menu=document.createElement('div');menu.className='pair-picker-menu';
 menu.innerHTML='<div class="pair-picker-heading"><strong>SELECT COIN PAIR</strong><span class="pair-picker-count"></span></div><input class="pair-picker-search" type="search" placeholder="Search symbol… e.g. BTCUSDT" aria-label="Search coin pairs"><div class="pair-picker-list" role="listbox"></div>';
 host.appendChild(menu);
 const search=menu.querySelector('.pair-picker-search'),list=menu.querySelector('.pair-picker-list'),count=menu.querySelector('.pair-picker-count');
 function render(){
  const all=currentAssets(),term=search.value.trim().toUpperCase(),matches=all.filter(symbol=>symbol.toUpperCase().includes(term));
  count.textContent=matches.length+' PAIRS';
  list.replaceChildren();
  if(!matches.length){const empty=document.createElement('div');empty.className='pair-picker-empty';empty.textContent='No matching pairs found.';list.appendChild(empty);return;}
  const fragment=document.createDocumentFragment();
  matches.forEach(symbol=>{
   const button=document.createElement('button');button.type='button';button.className='pair-picker-option'+(symbol===input.value?' selected':'');button.setAttribute('role','option');button.setAttribute('aria-selected',String(symbol===input.value));
   const name=document.createElement('span');name.className='pair-picker-symbol';name.textContent=symbol;
   const kind=document.createElement('span');kind.className='pair-picker-kind';kind.textContent=marketMode()==='forex'?'FOREX':'CRYPTO';
   button.append(name,kind);button.addEventListener('click',()=>{
    input.value=symbol;if(peer)peer.value=symbol;
    if(inputId==='asset'&&$('analysis-asset'))$('analysis-asset').value=symbol;
    if(inputId==='analysis-asset'&&$('asset'))$('asset').value=symbol;
    close();loadTradingView();
   });fragment.appendChild(button);
  });
  list.appendChild(fragment);
 }
 function open(){document.querySelectorAll('.pair-picker-menu.open').forEach(other=>{if(other!==menu){other.classList.remove('open');const owner=other.parentElement?.querySelector('input[aria-haspopup="listbox"]');if(owner)owner.setAttribute('aria-expanded','false');}});render();menu.classList.add('open');input.setAttribute('aria-expanded','true');search.value='';render();search.focus();}
 function close(){menu.classList.remove('open');input.setAttribute('aria-expanded','false');}
 input.addEventListener('click',e=>{e.preventDefault();menu.classList.contains('open')?close():open();});
 input.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '||e.key==='ArrowDown'){e.preventDefault();open();}if(e.key==='Escape')close();});
 search.addEventListener('input',render);
 document.addEventListener('click',e=>{if(!host.contains(e.target))close();});
}
function tvSymbol(){const mode=marketMode(),asset=selectedAsset();if(mode==='forex')return tvForex[asset]||'FX:'+asset;return 'BINANCE:'+asset;}
let wavePilotChartLib=null, wavePilotChartPromise=null, wavePilotCharts=Object.create(null),wavePilotChartRefreshTimer=null;
let activeChartPlan=null,activeChartPlanType='market',activeChartMeta=null,activeChartLines=Object.create(null);
function loadLightweightCharts(){
 if(window.LightweightCharts)return Promise.resolve(window.LightweightCharts);
 if(!wavePilotChartPromise)wavePilotChartPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://unpkg.com/lightweight-charts@4.2.2/dist/lightweight-charts.standalone.production.js';script.onload=()=>resolve(window.LightweightCharts);script.onerror=()=>reject(Error('Chart library could not load'));document.head.appendChild(script);});
 return wavePilotChartPromise;
}
function chartLevels(){
 const p=activeChartPlan;if(!p||!p.valid)return [];
 const limit=activeChartPlanType==='limit';
 const entry=Number(limit?p.limitEntry:p.entry),stop=Number(limit?(p.limitStop??p.stop):p.stop);
 const t1=Number(limit?p.limitTp1:p.tp1),t2=Number(limit?p.limitTp2:p.tp2),t3=Number(limit?p.limitTp3:p.tp3);
 if(![entry,stop,t1,t2,t3].every(v=>Number.isFinite(v)&&v>0))return [];
 return [{key:'sl',title:'STOP LOSS',price:stop,color:'#f16d7a'},{key:'entry',title:limit?'LIMIT ENTRY':'MARKET ENTRY',price:entry,color:'#60a5fa'},{key:'tp1',title:'TP1',price:t1,color:'#20c997'},{key:'tp2',title:'TP2',price:t2,color:'#20c997'},{key:'tp3',title:'TP3',price:t3,color:'#20c997'}];
}
function applyChartPriceLines(id){
 const item=wavePilotCharts[id];if(!item)return;
 (activeChartLines[id]||[]).forEach(line=>{try{item.series.removePriceLine(line);}catch(e){}});
 activeChartLines[id]=[];
 chartLevels().forEach(level=>{const line=item.series.createPriceLine({price:level.price,color:level.color,lineWidth:2,lineStyle:0,axisLabelVisible:true,title:level.title});activeChartLines[id].push(line);});
 const controls=document.querySelector('[data-level-controls="'+id+'"]');
 if(controls){const limitAvailable=!!(activeChartPlan?.valid&&Number(activeChartPlan.limitEntry)>0&&Number(activeChartPlan.limitStop)>0&&Number(activeChartPlan.limitTp1)>0&&Number(activeChartPlan.limitTp2)>0&&Number(activeChartPlan.limitTp3)>0);
 controls.querySelectorAll('[data-plan-type]').forEach(btn=>{btn.classList.toggle('active',btn.dataset.planType===activeChartPlanType);btn.disabled=btn.dataset.planType==='limit'&&!limitAvailable;});
 const note=controls.querySelector('.chart-level-status');if(note)note.textContent=activeChartPlan?.valid?(activeChartPlanType==='limit'?(limitAvailable?'LIMIT ORDER LEVELS':'Limit levels unavailable for this signal'):'MARKET ORDER LEVELS'):'Generate a valid signal to display trade levels';}
}
function setChartTradePlan(plan,type='market',meta=null){
 activeChartPlan=plan?.valid?plan:null;activeChartPlanType=type==='limit'?'limit':'market';activeChartMeta=meta;
 Object.keys(wavePilotCharts).forEach(applyChartPriceLines);
}
function addChartLevelControls(id,container){
 if(document.querySelector('[data-level-controls="'+id+'"]'))return;
 const controls=document.createElement('div');controls.className='chart-level-controls';controls.dataset.levelControls=id;
 controls.innerHTML='<div class="chart-level-heading"><b>TRADE LEVELS</b><span class="chart-level-status">Generate a valid signal to display trade levels</span></div><div class="chart-level-buttons"><button type="button" data-plan-type="market" class="active">Market Order</button><button type="button" data-plan-type="limit">Limit Order</button></div>';
 controls.addEventListener('click',e=>{const btn=e.target.closest('[data-plan-type]');if(!btn||btn.disabled)return;activeChartPlanType=btn.dataset.planType;Object.keys(wavePilotCharts).forEach(applyChartPriceLines);});
 container.parentElement.insertBefore(controls,container);
}
function chartInterval(){return tvIntervals[selectedTime()]||'60';}
async function loadTradingView(){
 const ids=['tradingview-chart','signal-tradingview-chart'],containers=ids.map(id=>({id,container:$(id)})).filter(x=>x.container);
 if(!containers.length)return;
 const asset=selectedAsset(),time=selectedTime(),mode=marketMode(),generation=++tvLoadGeneration;
 if($('analysis-asset'))$('analysis-asset').value=asset;
 if($('analysis-time')){$('analysis-time').value=time;$('analysis-time')._refreshChoicePicker?.();}
 containers.forEach(({id,container})=>{addChartLevelControls(id,container);container.innerHTML='<div class="chart-loading">Loading live market candles…</div>';if(wavePilotCharts[id]){try{wavePilotCharts[id].chart.remove();}catch(e){}delete wavePilotCharts[id];delete activeChartLines[id];}});
 if(mode==='forex'){containers.forEach(({container})=>container.innerHTML='<div class="chart-loading">Forex chart data requires a connected licensed OHLC provider. No simulated prices are displayed.</div>');return;}
 try{
  const [L]=await Promise.all([loadLightweightCharts()]);
  if(generation!==tvLoadGeneration)return;
  const base=mode==='futures'?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
  const response=await fetch(base+'?symbol='+encodeURIComponent(asset)+'&interval='+encodeURIComponent(time)+'&limit=500');
  if(!response.ok)throw Error('Market data service returned HTTP '+response.status);
  const rows=await response.json(),now=Date.now();
  const candles=rows.map(k=>({time:Math.floor(Number(k[0])/1000),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4])}));
  if(!candles.length)throw Error('No completed market candles were returned');
  if(generation!==tvLoadGeneration)return;
  containers.forEach(({id,container})=>{
   if(!container.isConnected)return;
   container.innerHTML='';
   const chart=L.createChart(container,{width:container.clientWidth||900,height:420,layout:{background:{type:'solid',color:'#0b1220'},textColor:'#9aabc3'},grid:{vertLines:{color:'#1d2a3d'},horzLines:{color:'#1d2a3d'}},rightPriceScale:{borderColor:'#334155'},timeScale:{borderColor:'#334155',timeVisible:true,secondsVisible:false},crosshair:{mode:L.CrosshairMode.Normal},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:true},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true}});
   const series=chart.addCandlestickSeries({upColor:'#20c997',downColor:'#f16d7a',borderUpColor:'#20c997',borderDownColor:'#f16d7a',wickUpColor:'#20c997',wickDownColor:'#f16d7a',priceLineVisible:true,lastValueVisible:true});
   series.setData(candles);chart.timeScale().fitContent();
   wavePilotCharts[id]={chart,series,asset,time,mode};applyChartPriceLines(id);
   if(typeof ResizeObserver!=='undefined'){const ro=new ResizeObserver(()=>{if(container.isConnected)chart.applyOptions({width:container.clientWidth||900});});ro.observe(container);wavePilotCharts[id].resizeObserver=ro;}
  });
 }catch(error){if(generation!==tvLoadGeneration)return;containers.forEach(({container})=>container.innerHTML='<div class="chart-loading">Live chart unavailable: '+String(error.message||error)+'</div>');console.warn('WavePilot chart error:',error);}
}
function resizeTradingViewCharts(){Object.values(wavePilotCharts).forEach(item=>{if(item?.chart&&item.chart.resize){const node=item.chart.chartElement?.();if(node)item.chart.resize(node.clientWidth||900,420);}});}
if(wavePilotChartRefreshTimer)clearInterval(wavePilotChartRefreshTimer);wavePilotChartRefreshTimer=setInterval(refreshWavePilotChartCandles,15000);
async function refreshWavePilotChartCandles(){
 if(document.hidden)return;
 const unique=new Map(Object.values(wavePilotCharts).map(item=>[item.mode+'|'+item.asset+'|'+item.time,item]));
 for(const item of unique.values()){
  try{
   const base=item.mode==='futures'?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
   const response=await fetch(base+'?symbol='+encodeURIComponent(item.asset)+'&interval='+encodeURIComponent(item.time)+'&limit=1');
   if(!response.ok)continue;const rows=await response.json(),k=rows[0];if(!k)continue;
   item.series.update({time:Math.floor(Number(k[0])/1000),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4])});
  }catch(error){console.warn('Live candle refresh unavailable:',error);}
 }
}

function buildTradePlan(bars,candidate){
 return window.WavePilotEngine?.buildTradePlan?.(bars,candidate)||null;
}
function buildUnifiedTradePlan(report,bars,waveCandidate){
 const selector=report?.selector,selected=selector?.selected,price=Number(report?.price);
 if(!selector||!['BUY','SELL'].includes(selector.decision)||!selected)
  return {valid:false,reasonType:'strategy',reason:selector?.reason||'Neither Elliott Wave nor Harmonic Pattern confirmed a setup. WAIT.',currentPrice:price,invalidation:null,invalidationLabel:'SETUP INVALIDATION'};
 if(selected.id==='elliott-wave'){
  const wavePlan=selected.plan?.valid?selected.plan:buildTradePlan(bars,waveCandidate||selected.candidate);
  if(wavePlan?.valid)return {...wavePlan,invalidationLabel:'ELLIOTT IMPULSE INVALIDATION',strategy:selected.label,strategyScore:selected.score,selectorReason:selector.reason};
  return wavePlan||{valid:false,reasonType:'quality',reason:'Elliott Wave trade-plan validation failed. WAIT.',currentPrice:price};
 }
 if(selected.id==='harmonic'){
  const h=selected.harmonic||report.harmonic?.best;
  if(!h||!Number.isFinite(Number(h.entry))||!Number.isFinite(Number(h.stop))||!h.targets)
   return {valid:false,reasonType:'risk',reason:'Harmonic pattern levels failed validation. WAIT.',currentPrice:price};
  const entry=Number(h.entry),stop=Number(h.stop),risk=Math.abs(entry-stop),bullish=h.direction==='bullish';
  const targetLevels=[h.targets.target1,h.targets.target2,h.targets.target3].map(Number).sort((a,b)=>bullish?a-b:b-a);
  if(!(risk>0)||targetLevels.some(v=>!Number.isFinite(v)||(bullish?v<=entry:v>=entry)))
   return {valid:false,reasonType:'risk',reason:'Harmonic stop or target levels are inconsistent. WAIT.',currentPrice:price};
  return {valid:true,direction:h.direction,entry,stop,entryType:h.entryType==='limit'?'limit':'market',invalidation:stop,invalidationLabel:'HARMONIC PATTERN INVALIDATION',
   tp1:targetLevels[0],tp2:targetLevels[1],tp3:targetLevels[2],
   limitEntry:null,limitStop:null,limitTp1:null,limitTp2:null,limitTp3:null,riskDistance:risk,atr:report.atr,
   rr1:'Pattern level',rr2:'Pattern level',rr3:'Pattern level',strategy:selected.label,strategyScore:selected.score,
   selectorReason:selector.reason,note:'XABCD pattern-based research plan with closed-candle reversal confirmation. Not validated execution advice.'};
 }
 return {valid:false,reasonType:'strategy',reason:'Unknown analysis method. WAIT.',currentPrice:price};
}
function displayMarketPrice(primary,secondary){const price=[primary,secondary].map(Number).find(value=>Number.isFinite(value)&&value>0);return price===undefined?'—':fmt(price);}
function applyStrategyGate(plan,bars,mode,asset,time){
 if(!plan||!plan.valid)return plan;
 const prior=window.WavePilotStrategies?.lastReport,market=mode==='futures'?'futures':'spot';
 const fail=reason=>({valid:false,reasonType:'strategy',reason,currentPrice:bars?.[bars.length-1]?.close,invalidation:plan.invalidation,direction:plan.direction});
 if(!prior||prior.market!==market||prior.symbol!==asset||prior.interval!==time)
  return fail('Elliott + Harmonic analysis is missing for this exact market, pair and timeframe. WAIT.');
 if(Date.now()-Number(prior.scannedAt||0)>5*60*1000)
  return fail('The Elliott + Harmonic analysis is stale. Run the two-method scan again.');
 if(Number(prior.report?.lastCandleTime)!==Number(bars?.[bars.length-1]?.time))
  return fail('The closed candle changed after analysis. Refresh the two-method scan before reviewing this setup.');
 const selected=prior.report?.selector?.selected,decision=prior.report?.selector?.decision;
 const expected=plan.direction==='bullish'?'BUY':'SELL';
 if(decision!==expected||selected?.direction!==plan.direction)
  return fail('The Elliott + Harmonic analysis did not confirm the same direction. Selector decision: '+(decision||'WAIT')+'.');
 return plan;
}
function applyStrategyGuard(out,mode,asset,time){
 if(!out)return;
 const prior=window.WavePilotStrategies?.lastReport,market=mode==='futures'?'futures':'spot';
 const notice=document.createElement('div');notice.className='notice strategy-guard-notice';
 if(!prior||prior.market!==market||prior.symbol!==asset||prior.interval!==time){
  notice.innerHTML='<b>ELLIOTT + HARMONIC CHECK REQUIRED · WAIT</b><br>Run the two-method analysis for this exact market, pair and timeframe. Wave levels remain an unconfirmed scenario until the scan completes.';
  out.prepend(notice);return;
 }
 const decision=prior.report?.selector?.decision||'WAIT',selected=prior.report?.selector?.selected;
 const fresh=Date.now()-Number(prior.scannedAt||0)<=5*60*1000;
 const sameCandle=Number(prior.report?.lastCandleTime)===Number(out.dataset.lastCandleTime);
 if(!fresh||!sameCandle){
  notice.innerHTML='<b>TWO-METHOD CHECK EXPIRED · WAIT</b><br>Run the Elliott + Harmonic analysis again. Its confirmation must match the latest completed candle.';
 }else if(decision==='WAIT'){
  notice.innerHTML='<b>ELLIOTT + HARMONIC: WAIT · NO TRADE</b><br>Neither method confirmed an eligible setup, or the two methods conflict. Wave levels remain scenarios only.';
 }else{
  const agrees=(decision==='BUY'&&selected?.direction==='bullish')||(decision==='SELL'&&selected?.direction==='bearish');
  notice.innerHTML=agrees
   ?'<b>TWO-METHOD CHECK: '+decision+' · '+(selected?.label||'PATTERN')+' CONFIRMED</b><br>The selected Elliott or Harmonic method passed its current closed-candle rules. This remains experimental and unvalidated.'
   :'<b>TWO-METHOD CHECK: CONFLICT · NO TRADE</b><br>The analysis does not confirm the same direction. No entry is issued.';
  if(!agrees)notice.classList.add('strategy-guard-warning');
 }
 out.prepend(notice);
}
window.addEventListener('wavepilot:strategy-report',()=>{scanLiveCandles();});
window.addEventListener('wavepilot:order-preview',event=>{const plan=event.detail,mode=$('order-market')?.value||marketMode(),asset=$('order-symbol')?.value?.trim().toUpperCase()||selectedAsset();if($('market-type')){$('market-type').value=mode;$('market-type')._refreshChoicePicker?.();}if($('analysis-market')){$('analysis-market').value=mode;$('analysis-market')._refreshChoicePicker?.();}syncMarketSelectors();if($('asset'))$('asset').value=asset;if($('analysis-asset'))$('analysis-asset').value=asset;setChartTradePlan(plan,'limit',{asset,mode,time:selectedTime()});loadTradingView();});

function renderTradePlan(plan,waitMessage,currentPrice=null){
 const waiting=!plan||!plan.valid;
 if(waiting){
  const price=displayMarketPrice(currentPrice,plan?.currentPrice);
  const message=String(waitMessage||plan?.reason||'No qualifying Elliott Wave or Harmonic setup is available.').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const scanCompleted=plan?.reasonType!=='data';
  const assuranceTitle=scanCompleted?'WavePilot AI has completed this market scan.':'WavePilot AI could not complete a reliable market scan.';
  const assuranceText=scanCompleted?'Only qualifying Elliott Wave + Fibonacci or Harmonic XABCD setups can produce an entry. Conflicting or weak setups remain WAIT.':'No new trading signal is available because the required market data or provider connection is unavailable.';
  return '<section class="trade-plan unavailable wait-card"><div class="signal-hero"><span class="trade-plan-kicker">WAVEPILOT AI · MARKET INTELLIGENCE</span><h3><span class="wait-pulse"></span> Patience Is Part of the Strategy.</h3><p>'+message+'</p></div><div class="wait-assurance"><b>'+assuranceTitle+'</b><p>'+assuranceText+'</p><strong>The best trade is sometimes the one you don’t take.</strong></div><div class="signal-level-grid"><div><small>LIVE PRICE</small><b>'+price+'</b></div></div><p class="trade-plan-note">Browser alerts run only while this page is open. No exchange orders are placed. No forced trades. No guaranteed outcomes.</p></section>';
 }
 const isLong=plan.direction==='bullish';
 const side=isLong?'BUY':'SELL';
 const orderType=plan.entryType==='limit'?'LIMIT ORDER':'MARKET ORDER';
 const orderReason=plan.entryType==='limit'?'Entry is waiting at the strategy-defined retracement / PRZ price.':'Entry is confirmed on the latest completed candle; the plan uses the confirmed market entry.';
 return '<section class="trade-plan '+(isLong?'long':'short')+'"><div class="signal-hero"><span class="trade-plan-kicker">WAVEPILOT AI SIGNAL</span><h3>'+(isLong?'▲ BUY':'▼ SELL')+'</h3><p>'+ (isLong?'Bullish setup confirmed by the signal engine.':'Bearish setup confirmed by the signal engine.')+'</p><div class="order-type-banner"><small>ORDER TYPE · AUTO SELECTED</small><strong>'+orderType+'</strong><span>'+orderReason+'</span></div></div><div class="signal-level-grid"><div><small>ENTRY</small><b>'+fmt(plan.entry)+'</b></div><div class="level-stop"><small>STOP LOSS</small><b>'+fmt(plan.stop)+'</b></div><div class="level-target"><small>TAKE PROFIT 1</small><b>'+fmt(plan.tp1)+'</b></div><div class="level-target"><small>TAKE PROFIT 2</small><b>'+fmt(plan.tp2)+'</b></div><div class="level-target"><small>TAKE PROFIT 3</small><b>'+fmt(plan.tp3)+'</b></div></div><p class="trade-plan-note">AI analysis is an estimate, not a guaranteed result. Always manage your risk.</p></section>';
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
 const currentKey=plan&&plan.valid?[mode,asset,time,plan.direction,plan.entryType||'market',plan.entry,plan.stop,plan.tp3].join('|'):null;
 if(alertEnabled&&currentKey&&currentKey!==previousAlertState){sendEntryAlert(plan.direction==='bullish'?'BUY ENTRY SETUP READY':'SELL ENTRY SETUP READY',asset+' · '+time+' · Estimated entry '+fmt(plan.entry)+' · SL '+fmt(plan.stop));}
 if(alertEnabled&&previousAlertState&&!currentKey&&plan&&!plan.valid&&plan.reasonType==='invalidation'&&plan.reason){sendEntryAlert('SETUP INVALIDATED',asset+' · '+time+' · '+plan.reason,'invalid');}
 previousAlertState=currentKey;
 const marketLabel=mode==='forex'?'Forex · live OHLC unavailable':mode==='futures'?'Binance USDⓈ-M Futures':'Binance Spot';
  const html='<div class="signal-context"><b>'+asset+'</b><span>'+time+' · '+marketLabel+'</span></div>'+renderTradePlan(plan,reason,currentPrice);
 setChartTradePlan(plan,plan?.entryType==='limit'?'limit':'market',{asset,time,mode});
 if(plan&&plan.valid)window.WavePilotJournal?.trackSignal({symbol:asset,timeframe:time,market:mode,direction:plan.direction,entry:plan.entry,stop:plan.stop,tp1:plan.tp1,tp2:plan.tp2,tp3:plan.tp3,entryType:plan.entryType||'market',signalCandleTime:plan.signalCandleTime??null});
 const latest=$('signal-card'),history=$('signal-history'),dashboard=$('dashboard-trade-plan');
 if(latest){latest.className='signal-widget';latest.innerHTML=html;}
 if(history){history.className='signal-widget';history.innerHTML=html;}
 if(dashboard){dashboard.className='signal-widget';dashboard.innerHTML=html;}
}
function calculateRisk(){
 const bal=Number($('balance').value),risk=Number($('risk-percent').value),entry=Number($('entry').value),stop=Number($('stop').value);
 if(!(bal>0&&risk>0&&risk<=5&&entry>0&&stop>0&&entry!==stop)){$('risk-output').innerHTML='<span>Enter a positive balance, entry and stop-loss. Risk must be 0.1%–5%.</span>';$('risk-preview').textContent='—';$('risk-preview-pct').textContent='—';$('balance-preview').textContent='—';$('risk-metric').textContent='—';return;}
 const amount=bal*risk/100,qty=amount/Math.abs(entry-stop);
 $('risk-output').innerHTML='<span>Risk amount</span><strong>$'+fmt(amount)+'</strong><span>Stop distance</span><strong>'+fmt(Math.abs(entry-stop))+'</strong><span>Position quantity</span><strong>'+qty.toFixed(6)+' units</strong><small>Illustrative calculation excluding fees, slippage, leverage, lot sizes and contract specifications. Verify with your exchange before use.</small>';
 $('risk-preview').textContent='$'+fmt(amount);$('risk-preview-pct').textContent=risk.toFixed(2)+'%';$('balance-preview').textContent='$'+fmt(bal);$('risk-metric').textContent=risk.toFixed(1)+'%';
}
function showPage(id){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p.id===id));document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===id));const labels={overview:'Overview',analysis:'Wave Analysis',signals:'Trading Signal',journal:'Paper Journal','signal-tracker':'Signal Tracker',opportunities:'Market Scanner',backtesting:'Performance & Tests','order-planner':'Limit Order Planner',risk:'Risk Manager',plans:'Plans & Billing',settings:'Settings'};$('page-title').textContent=labels[id]||'Overview';if(id==='overview'||id==='signals')setTimeout(resizeTradingViewCharts,150);}

let autoScanRunning=false;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function runAutomaticScan(){
 if(autoScanRunning)return;
 const mode=$('analysis-market').value,time=$('analysis-time').value;
 const status=$('auto-scan-status'),results=$('auto-scan-results'),run=$('auto-scan-run');
 if(mode==='forex'){status.textContent='Forex automatic scanning is not enabled. A licensed Forex OHLC provider is required.';results.textContent='No Forex scan was run.';return;}
 autoScanRunning=true;run.disabled=true;results.className='empty-state';results.textContent='Preparing eligible pairs…';
 status.textContent='Loading Binance market activity…';
 try{
  const futures=mode==='futures';
  const tickerUrl=futures?'https://fapi.binance.com/fapi/v1/ticker/24hr':'https://api.binance.com/api/v3/ticker/24hr';
  const response=await fetch(tickerUrl);if(!response.ok)throw Error('Binance ticker service HTTP '+response.status);
  const tickers=await response.json();
  const allowed=new Set(currentAssets()),limit=Number($('auto-scan-limit').value)||20;
  const stableBases=new Set(['USDC','BUSD','TUSD','FDUSD','USDP','DAI','USDE','USDS','PYUSD','EUR','EURI','USTC','USDD','FRAX']);
  const leveragedSuffixes=['UP','DOWN','BULL','BEAR'];
  const eligible=tickers.filter(t=>{
   if(!allowed.has(t.symbol)||!t.symbol.endsWith('USDT'))return false;
   const base=t.symbol.slice(0,-4);
   return !stableBases.has(base)&&!leveragedSuffixes.some(s=>base.endsWith(s))&&Number(t.quoteVolume)>=1000000;
  }).sort((a,b)=>Number(b.quoteVolume)-Number(a.quoteVolume)).slice(0,limit);
  if(!eligible.length)throw Error('No eligible liquid USDT pairs were returned.');
  const base=futures?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
  const found=[],errors=[];
  results.className='';results.innerHTML='<p>Scanning '+eligible.length+' liquid pairs with Elliott Wave + Harmonic XABCD…</p>';
  for(let i=0;i<eligible.length;i++){
   const ticker=eligible[i],symbol=ticker.symbol;
   status.textContent='Two-method scan '+(i+1)+' / '+eligible.length+' · '+symbol+' · '+time;
   try{
    const candleResponse=await fetch(base+'?symbol='+encodeURIComponent(symbol)+'&interval='+encodeURIComponent(time)+'&limit=220');
    if(!candleResponse.ok)throw Error('Kline HTTP '+candleResponse.status);
    const raw=await candleResponse.json();
    const bars=raw.filter(k=>Number(k[6])<Date.now()).map(k=>({time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
    if(bars.length<100)throw Error('Not enough closed candles');
    const wave=window.WavePilotEngine.analyze(bars,{style:$('analysis-style')?.value||'conservative'});
    const report=window.WavePilotStrategies.analyze(bars,wave);
    const selector=report.selector,selected=selector?.selected;
    if(['BUY','SELL'].includes(selector?.decision)&&selected){
     found.push({symbol,direction:selector.decision,strategy:selected.label||selected.id,score:Number(selected.score)||0,
       price:bars[bars.length-1].close,change:Number(ticker.priceChangePercent)||0,volume:Number(ticker.quoteVolume)||0});
    }
   }catch(error){errors.push(symbol+' ('+error.message+')');}
   results.innerHTML='<p>Completed '+(i+1)+' / '+eligible.length+' pairs · '+found.length+' confirmed two-method setup(s).</p>';
   await wait(120);
  }
  found.sort((a,b)=>b.score-a.score||b.volume-a.volume);
  status.textContent='Two-method scan complete · '+eligible.length+' pairs checked · '+found.length+' confirmed setup(s) · '+errors.length+' data issue(s).';
  if(found.length){
   results.className='';
   results.innerHTML='<h3>Confirmed Elliott + Harmonic opportunities</h3><p>Only BUY / SELL decisions from the two-method selector are shown. Opposing method confirmations remain WAIT.</p><div class="auto-scan-table"><div class="auto-scan-row auto-scan-head"><span>Pair</span><span>Direction</span><span>Selected setup</span><span>Rule-fit / price</span></div>'+
    found.map(item=>'<div class="auto-scan-row"><b>'+item.symbol+'</b><span>'+item.direction+'</span><span>'+item.strategy+'</span><span><b>'+item.score+'/100</b> · '+fmt(item.price)+'</span></div>').join('')+'</div><p class="quality-legend">Rule-fit scores rank pattern matches; they are not win probabilities or evidence of profitability. Review each setup in Trading Signals before taking any action.</p>';
  }else{
   results.className='empty-state';
   results.textContent='No qualifying Elliott Wave or Harmonic XABCD setup was confirmed among the '+eligible.length+' scanned pairs. WAIT is a valid result; no trade has been forced.';
  }
  if(errors.length)results.innerHTML+='<p class="scan-errors">Data issues: '+errors.slice(0,8).join(' · ')+(errors.length>8?' · and '+(errors.length-8)+' more':'')+'</p>';
 }catch(error){
  status.textContent='Automatic scan stopped: '+error.message;
  results.className='empty-state';results.textContent='Could not complete the two-method scan. Check the connection and try again.';
 }finally{autoScanRunning=false;run.disabled=false;}
}

let opportunityScanRunning=false;
function setOpportunityMode(mode){
 const crypto=mode==='crypto';
 document.querySelectorAll('[data-opportunity-mode]').forEach(button=>{
  const active=button.dataset.opportunityMode===mode;
  button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));
 });
 $('crypto-opportunities').hidden=!crypto;
 $('forex-opportunities').hidden=crypto;
}
async function runOpportunityScan(){
 if(opportunityScanRunning)return;
 const market=$('opportunity-crypto-market').value,time=$('opportunity-timeframe').value,limit=Number($('opportunity-count').value)||10;
 const status=$('opportunity-status'),results=$('opportunity-results'),button=$('opportunity-scan');
 opportunityScanRunning=true;button.disabled=true;button.textContent='Scanning…';status.textContent='Loading live Binance market activity…';results.className='empty-state';results.textContent='Preparing eligible pairs…';
 try{
  const futures=market==='futures',tickerUrl=futures?'https://fapi.binance.com/fapi/v1/ticker/24hr':'https://api.binance.com/api/v3/ticker/24hr';
  const tickerResponse=await fetch(tickerUrl);if(!tickerResponse.ok)throw Error('Binance ticker service HTTP '+tickerResponse.status);
  const tickers=await tickerResponse.json();
  const stableBases=new Set(['USDC','BUSD','TUSD','FDUSD','USDP','DAI','USDE','USDS','PYUSD','EUR','EURI','USTC','USDD','FRAX']);
  const leveragedSuffixes=['UP','DOWN','BULL','BEAR'];
  const eligible=tickers.filter(t=>{
   if(!t.symbol?.endsWith('USDT'))return false;
   const base=t.symbol.slice(0,-4);
   return !stableBases.has(base)&&!leveragedSuffixes.some(s=>base.endsWith(s))&&Number(t.quoteVolume)>=5000000;
  }).sort((a,b)=>Number(b.quoteVolume)-Number(a.quoteVolume)).slice(0,limit);
  if(!eligible.length)throw Error('No sufficiently liquid USDT pairs were returned.');
  const klineBase=futures?'https://fapi.binance.com/fapi/v1/klines':'https://api.binance.com/api/v3/klines';
  const ranked=[],errors=[];
  results.className='';results.innerHTML='<p>Scanning '+eligible.length+' high-volume pairs with Elliott Wave and Harmonic Pattern analysis…</p>';
  for(let i=0;i<eligible.length;i++){
   const ticker=eligible[i],symbol=ticker.symbol;
   status.textContent='Analysing '+(i+1)+' / '+eligible.length+' · '+symbol+' · '+time;
   try{
    const response=await fetch(klineBase+'?symbol='+encodeURIComponent(symbol)+'&interval='+encodeURIComponent(time)+'&limit=220');
    if(!response.ok)throw Error('Kline HTTP '+response.status);
    const raw=await response.json(),bars=raw.filter(k=>Number(k[6])<Date.now()).map(k=>({time:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
    if(bars.length<100)throw Error('Not enough closed candles');
    const wave=window.WavePilotEngine?.analyze?.(bars,{style:$('analysis-style')?.value||'conservative'});
    const report=window.WavePilotStrategies?.analyze?.(bars,wave)||null;
    const selector=report?.selector;
    if(selector&&['BUY','SELL'].includes(selector.decision)&&selector.selected){
     ranked.push({symbol,direction:selector.decision,score:Number(selector.selected.score)||0,strategy:selector.selected.label||selector.selected.id||'Strategy setup',price:bars[bars.length-1].close,change:Number(ticker.priceChangePercent)||0,volume:Number(ticker.quoteVolume)||0});
    }
   }catch(error){errors.push(symbol+': '+error.message);}
   results.innerHTML='<p>Checked '+(i+1)+' / '+eligible.length+' pairs · '+ranked.length+' directional setup(s) found.</p>';
   await wait(100);
  }
  ranked.sort((a,b)=>b.score-a.score||b.volume-a.volume);
  status.textContent='Scan complete · '+eligible.length+' liquid pairs checked · '+ranked.length+' directional setup(s) · '+errors.length+' data issue(s).';
  if(!ranked.length){
   results.className='empty-state';results.textContent='No strong BUY or SELL setup was confirmed among the scanned pairs. WAIT is the correct result; no trade has been forced.';
  }else{
   results.className='';
   results.innerHTML='<div class="opportunity-result-head"><b>TOP CURRENT OPPORTUNITIES</b><span>Ranked by pattern rule-fit score</span></div><div class="opportunity-list">'+ranked.map((item,index)=>'<div class="opportunity-row"><span class="opportunity-rank">#'+(index+1)+'</span><div class="opportunity-symbol"><b>'+item.symbol+'</b><small>'+item.strategy+'</small></div><span class="opportunity-direction '+(item.direction==='BUY'?'buy':'sell')+'">'+item.direction+'</span><div class="opportunity-numbers"><b>'+fmt(item.price)+'</b><small>24h '+(item.change>=0?'+':'')+item.change.toFixed(2)+'%</small></div><span class="opportunity-score">'+item.score+'/100</span></div>').join('')+'</div><p class="opportunity-disclaimer">Pattern scores are rule-fit rankings, not win probabilities. Review the pair in AI Trading Signal before considering any trade.</p>';
  }
  if(errors.length)results.innerHTML+='<p class="scan-errors">Data issues: '+errors.slice(0,5).join(' · ')+(errors.length>5?' · and '+(errors.length-5)+' more':'')+'</p>';
 }catch(error){
  status.textContent='Scan could not complete: '+error.message;results.className='empty-state';results.textContent='Live market scan unavailable. Check your connection and try again.';
 }finally{opportunityScanRunning=false;button.disabled=false;button.textContent='Find Best Coins';}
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
function updateWaveScenario(result,strategyReport,unifiedPlan,fallbackMessage=''){
 const number=$('wave-scenario-number'),title=$('wave-scenario-title'),status=$('wave-scenario-status');
 if(!number||!title||!status)return;
 const candidate=result?.candidate||null,selected=strategyReport?.selector?.selected||null;
 const invalidation=$('invalidation'),target=$('target'),alternative=$('alternative-count');
 if(!candidate){
  number.textContent='—';
  title.textContent=selected?.id==='harmonic'?'No Elliott count · Harmonic selected':'No valid Elliott count';
  status.textContent=fallbackMessage||strategyReport?.selector?.reason||'No Elliott impulse passed the current structural rules.';
  if(invalidation)invalidation.textContent='—';
  if(target)target.textContent='—';
  if(alternative)alternative.textContent='—';
  return;
 }
 number.textContent='⑤';
 title.textContent=(candidate.direction==='bullish'?'Bullish':'Bearish')+' five-wave candidate';
 const grade=candidate.fibQuality?.grade||'C';
 status.textContent=(candidate.fresh===false?'Stale pivot · excluded':'Fresh pivot')+' · Grade '+grade+' · Score '+(Number.isFinite(Number(candidate.qualityScore))?candidate.qualityScore:'—')+'/100 · Scenario only';
 if(invalidation)invalidation.textContent=Number.isFinite(Number(candidate.invalidation?.price))?fmt(candidate.invalidation.price):'—';
 if(target)target.textContent=selected?.id==='elliott-wave'&&unifiedPlan?.valid?fmt(unifiedPlan.tp3):'—';
 if(alternative){const pattern=result?.correction?.pattern;alternative.textContent=pattern?(pattern.toLowerCase()==='abc'?'ABC':String(pattern).replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase())):'—';}
}

async function scanLiveCandles(){
 const mode=$('analysis-market').value,asset=$('analysis-asset').value,time=$('analysis-time').value,out=$('wave-live-result'),summary=$('analysis-result');
 if(window.WavePilotStrategies)window.WavePilotStrategies.lastReport=null;
 if(mode==='forex'){
   const reason='Forex pair selected: '+asset+'. Chart preview is available through TradingView, but live OHLC scanning needs a licensed Forex data provider and a secure server-side API connection. No simulated Forex signal will be shown.';
   out.className='panel empty-state';out.textContent=reason;summary.className='panel';summary.textContent='Forex data adapter is not connected. Do not treat chart display as a live scanner feed.';
   window.WavePilotStrategies.lastReport=null;
   updateWaveScenario(null,null,null,'Forex OHLC data is not connected; no live Elliott count is available.');
   updateSignalWidgets({valid:false,reasonType:'data',reason,currentPrice:null},asset,time,mode,reason,null);
   return;
  }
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
  let livePrice=null;const tickerUrls=mode==='futures'?['https://fapi.binance.com/fapi/v1/ticker/price?symbol='+encodeURIComponent(asset),'https://fapi.binance.com/fapi/v1/premiumIndex?symbol='+encodeURIComponent(asset)]:['https://api.binance.com/api/v3/ticker/price?symbol='+encodeURIComponent(asset),'https://api.binance.com/api/v3/ticker/24hr?symbol='+encodeURIComponent(asset)];for(const tickerUrl of tickerUrls){try{const tickerResponse=await fetch(tickerUrl);if(!tickerResponse.ok)continue;const ticker=await tickerResponse.json();const parsed=Number(ticker.price??ticker.markPrice??ticker.lastPrice);if(Number.isFinite(parsed)&&parsed>0){livePrice=parsed;break;}}catch(tickerError){console.warn('Market ticker endpoint unavailable:',tickerError);}}if(!(Number.isFinite(Number(livePrice))&&Number(livePrice)>0)){const candleClose=Number(bars[bars.length-1]?.close);livePrice=Number.isFinite(candleClose)&&candleClose>0?candleClose:null;}const analysisStyle=$('analysis-style')?.value||'conservative';const result=window.WavePilotEngine.analyze(bars,{style:analysisStyle,higherTimeframeBars}),candidate=result.candidate;const strategyReport=window.WavePilotStrategies?.analyze?.(bars,result)||null;const strategyMarket=mode==='futures'?'futures':'spot';if(strategyReport)window.WavePilotStrategies.lastReport={report:strategyReport,market:strategyMarket,symbol:asset,interval:time,scannedAt:Date.now()};const unifiedPlan=buildUnifiedTradePlan(strategyReport,bars,candidate);if(unifiedPlan?.valid)unifiedPlan.signalCandleTime=bars[bars.length-1]?.time??null;const comparisonHtml=renderWaveComparison(result.comparison,result.candidates);updateWaveScenario(result,strategyReport,unifiedPlan);
  summary.className='panel';summary.innerHTML='<div class="analysis-result"><h3>'+asset+' · '+time+' · Binance '+(mode==='futures'?'USDⓈ-M Futures':'Spot')+'</h3><p>Market candles loaded: '+result.barCount+' · Confirmed swing pivots: '+result.pivotCount+' · Last candle: '+new Date(result.updatedAt).toLocaleString()+'</p><p>Data source: Binance public '+(mode==='futures'?'USDⓈ-M Futures':'Spot')+' candles. Only completed candles are used; the still-forming candle is excluded.</p><p>Higher-timeframe context: '+(result.multiTimeframe?(result.multiTimeframe.bullish.trend.toUpperCase()+' on '+higherTimeframeInterval+' · '+(candidate?(candidate.higherTimeframe.aligned?'aligned with this count':candidate.higherTimeframe.conflict?'conflicts with this count':'mixed / neutral'):'context checked')):(higherTimeframeError?'unavailable ('+higherTimeframeError+')':'not configured for this interval'))+'.</p></div>';
  if(!candidate){const reason='No valid five-wave Elliott count was found. Checking for an independent Harmonic Pattern setup.';updateSignalWidgets(unifiedPlan,asset,time,mode,unifiedPlan?.valid?null:(strategyReport?.selector?.reason||reason),livePrice);out.className='panel';out.innerHTML=renderTradePlan(unifiedPlan,reason,livePrice)+comparisonHtml+'<div class="empty-state"><b>No valid overall five-wave Elliott candidate found.</b><br>Only Elliott Wave and Harmonic Pattern setups are eligible. A confirmed Harmonic setup can still qualify independently; conflicting directions remain WAIT.</div>';return;}
  const correction=result.correction,p=candidate.points,f=candidate.fib;const waveMapHtml=renderWaveMap(bars,candidate,correction);const tradePlan=unifiedPlan;updateSignalWidgets(tradePlan,asset,time,mode,tradePlan?.valid?null:strategyReport?.selector?.reason,livePrice);
  const correctionLabels=correction?.pattern==='contracting-triangle'?['A','B','C','D','E']:['A','B','C'];
  const correctionHtml=correction?'<h4>Correction pattern · '+(correction.pattern||'forming')+'</h4><p>'+correction.note+'</p>'+(correction.points.length?'<div class="wave-result-grid">'+correction.points.map((x,i)=>'<div class="wave-point"><small>Wave '+(correctionLabels[i]||i+1)+'</small><b>'+fmt(x.price)+'</b></div>').join('')+'</div>':'')+(correction.pattern==='contracting-triangle'?'<p>Upper boundary contracting: '+(correction.rules.upperBoundaryContracting?'Passed':'Not passed')+' · Lower boundary rising: '+(correction.rules.lowerBoundaryRising?'Passed':'Not passed')+'</p>':'<ul><li>Wave B stays within Wave 5 extreme: '+(correction.rules.bWithinWave5?'Passed':'Not passed')+'</li><li>Wave C extends beyond Wave A: '+(correction.rules.cBeyondA?'Passed':'Not passed')+'</li><li>Wave B retracement: '+(Number.isFinite(correction.rules.bRetracement)?(correction.rules.bRetracement*100).toFixed(1)+'%':'—')+'</li></ul>')+'<p><small>Correction patterns are simplified candidates and require manual Elliott Wave review.</small></p>':'';
  out.className='panel';out.innerHTML=renderTradePlan(tradePlan,null,livePrice)+comparisonHtml+waveMapHtml+'<div class="analysis-result"><h3>'+candidate.direction.toUpperCase()+' five-wave candidate</h3><p>Multi-scale Elliott Wave Engine v'+(result.version||'3')+' · Structural checks: '+(candidate.structuralChecksPassed??4)+'/'+(candidate.structuralChecksTotal??4)+' · Style '+result.analysisStyle.toUpperCase()+' · Pivot depth '+candidate.pivotDepth+' · Heuristic structure score '+candidate.qualityScore+'/100 · Pivot age '+candidate.pivotAge+' candles. Score is not a probability or a confirmed wave count.</p><div class="wave-result-grid">'+p.map((x,i)=>'<div class="wave-point"><small>'+(i===0?'Origin':'Wave '+i)+'</small><b>'+fmt(x.price)+'</b></div>').join('')+'</div><h4>Fibonacci measurements</h4><p>Heuristic quality grade: <b class="quality-grade grade-'+(candidate.fibQuality?.grade||'C').toLowerCase()+'">'+(candidate.fibQuality?.grade||'C')+'</b> · '+(candidate.fibQuality?.passed??0)+'/3 preferred ranges matched.</p><ul><li>Wave 2 retracement: '+(f.wave2Retracement*100).toFixed(1)+'% · preferred 38.2%–78.6%: '+(candidate.fibQuality?.checks?.wave2Preferred?'Yes':'No')+'</li><li>Wave 3 / Wave 1: '+f.wave3Extension.toFixed(2)+'× · preferred 1.618×–2.618×: '+(candidate.fibQuality?.checks?.wave3Preferred?'Yes':'No')+'</li><li>Wave 4 retracement: '+(f.wave4Retracement*100).toFixed(1)+'% · preferred 23.6%–50%: '+(candidate.fibQuality?.checks?.wave4Preferred?'Yes':'No')+'</li></ul><h4>Rule checks</h4><ul><li>Wave 2 does not retrace beyond origin: '+(candidate.rules.wave2WithinStart?'Passed':'Failed')+'</li><li>Wave 3 is not the shortest motive wave: '+(candidate.rules.wave3NotShortest?'Passed':'Failed')+'</li><li>Wave 4 overlap check: '+(candidate.rules.noWave4Overlap?'Passed':'Failed')+'</li><li>Wave 5 extends beyond Wave 3: '+(candidate.rules.wave5ExtendsWave3?'Passed':'Failed')+'</li></ul>'+correctionHtml+'<p><b>Important:</b> Preliminary pivot-based analysis only. A passing checklist is not a probability of success or a confirmed wave count. Trade levels are rule-based educational estimates, not validated signals.</p></div>';
  initWaveMapControls(out);
 }catch(error){
   const reason='Could not retrieve or analyze candles: '+error.message+'. Check your connection or try another symbol/timeframe.';
   out.className='panel empty-state';out.textContent=reason;
   if(window.WavePilotStrategies)window.WavePilotStrategies.lastReport=null;
   updateWaveScenario(null,null,null,'Scan unavailable; no new Elliott count was confirmed.');
   updateSignalWidgets({valid:false,reasonType:'data',reason,currentPrice:null},asset,time,mode,reason,null);
  }
}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.page)));
document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>showPage(b.dataset.goto)));
$('dashboard-trade-scan').addEventListener('click',()=>{showPage('signals');scanLiveCandles();});
$('alert-toggle').addEventListener('click',toggleEntryAlerts);$('refresh').addEventListener('click',loadTradingView);$('asset').addEventListener('change',()=>{const pair=$('asset').value.trim().toUpperCase();$('asset').value=pair;$('analysis-asset').value=pair;loadTradingView();});$('asset').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('asset').blur();}});$('timeframe').addEventListener('change',loadTradingView);
$('market-type').addEventListener('change',()=>{syncMarketSelectors();loadTradingView();});
$('analysis-market').addEventListener('change',()=>{const mode=$('analysis-market').value;$('market-type').value=mode;$('market-type')._refreshChoicePicker?.();syncMarketSelectors();$('analysis-market').value=mode;$('analysis-market')._refreshChoicePicker?.();loadTradingView();});
$('analysis-asset').addEventListener('change',()=>{const pair=$('analysis-asset').value.trim().toUpperCase();$('analysis-asset').value=pair;$('asset').value=pair;loadTradingView();});$('analysis-asset').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('analysis-asset').blur();}});
$('analysis-time').addEventListener('change',()=>{$('timeframe').value=$('analysis-time').value;loadTradingView();});
$('analyze-btn').addEventListener('click',()=>{showPage('analysis');scanLiveCandles();});
$('analysis-run').addEventListener('click',scanLiveCandles);$('auto-scan-run').addEventListener('click',runAutomaticScan);$('calculate').addEventListener('click',calculateRisk);$('opportunity-scan').addEventListener('click',runOpportunityScan);document.querySelectorAll('[data-opportunity-mode]').forEach(button=>button.addEventListener('click',()=>setOpportunityMode(button.dataset.opportunityMode)));
window.addEventListener('resize',resizeTradingViewCharts);
initCoinPairPicker('asset','analysis-asset');initCoinPairPicker('analysis-asset','asset');initChoicePicker('market-type','MARKET');initChoicePicker('timeframe','TIMEFRAME');initChoicePicker('analysis-market','MARKET');initChoicePicker('analysis-time','TIMEFRAME');syncMarketSelectors();loadExchangeSymbols();loadTradingView();calculateRisk();
