/* WavePilot Trade Decision Monitor — read-only Binance paper-position review. */
(() => {
  'use strict';
  const KEY='wavepilot.paper-journal.v1';
  const $=id=>document.getElementById(id);
  const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:8});
  const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const intervals=new Set(['1m','3m','5m','15m','30m','1h','2h','4h','6h','8h','12h','1d','3d','1w','1M']);
  const intervalMs={'1m':60000,'3m':180000,'5m':300000,'15m':900000,'30m':1800000,'1h':3600000,'2h':7200000,'4h':14400000,'6h':21600000,'8h':28800000,'12h':43200000,'1d':86400000,'3d':259200000,'1w':604800000};
  const read=()=>{try{const v=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(v)?v:[]}catch{return[]}};
  const write=rows=>localStorage.setItem(KEY,JSON.stringify(rows));
  function mount(){
    const list=$('journal-list'); if(!list||$('trade-decision-panel'))return;
    const panel=document.createElement('section');panel.id='trade-decision-panel';panel.className='trade-decision-panel';
    panel.innerHTML='<div class="trade-decision-head"><div><b>AI TRADE DECISION ASSISTANT</b><small>HOLD · CLOSE · PROTECT · PARTIAL CLOSE · WAIT</small></div><button id="trade-decision-refresh" class="secondary" type="button">Refresh decisions</button></div><p class="trade-decision-disclaimer">Read-only analysis of saved paper positions using fully closed Binance candles. It never sends, closes or modifies an exchange order.</p><div id="trade-decision-status" role="status">Ready to review open journal positions.</div><div id="trade-decision-list"></div>';
    list.parentNode.insertBefore(panel,list.nextSibling);
    $('trade-decision-refresh').addEventListener('click',()=>refresh(true));
    panel.addEventListener('click',event=>{
      const fill=event.target.closest('[data-trade-fill]');
      const activate=event.target.closest('[data-trade-activate]');
      const close=event.target.closest('[data-trade-close]');
      if(fill){const rows=read(),row=rows.find(x=>x.id===fill.dataset.tradeFill);if(!row)return;
        if(!confirm('Confirm that this limit order was actually filled on your exchange? Price touching the level alone does not prove a fill.'))return;
        const entered=prompt('Enter your actual average fill price:',String(row.entry));const actual=Number(entered);
        if(entered===null||!(actual>0&&Number.isFinite(actual)))return;
        row.filledAt=new Date().toISOString();row.positionConfirmedAt=row.filledAt;row.fillPrice=actual;row.actualEntry=actual;row.reviewStatus='user_confirmed_fill';row.decisionMilestones={};row.note='User confirmed the limit entry was actually filled; actual average fill price was entered manually.';write(rows);refresh(true);
      }
      if(activate){const rows=read(),row=rows.find(x=>x.id===activate.dataset.tradeActivate);if(!row)return;
        if(!confirm('Confirm that you actually opened this position on your exchange? This only starts local monitoring; it does not place an order.'))return;
        const entered=prompt('Enter your actual average entry price:',String(row.entry));const actual=Number(entered);
        if(entered===null||!(actual>0&&Number.isFinite(actual)))return;
        row.filledAt=new Date().toISOString();row.positionConfirmedAt=row.filledAt;row.actualEntry=actual;row.fillPrice=actual;row.reviewStatus='user_confirmed_position';row.decisionMilestones={};row.note='User confirmed that the position is open and entered the actual average entry price.';write(rows);refresh(true);
      }
      if(close){const rows=read(),row=rows.find(x=>x.id===close.dataset.tradeClose);if(!row)return;
        if(!confirm('Mark this position as manually closed? This only updates the local journal; it does not close an exchange position.'))return;
        row.result='manual_closed';row.reviewStatus='user_closed';row.userClosedAt=new Date().toISOString();row.note='User marked this position as manually closed. Exchange execution was not verified.';write(rows);render([]);refresh(true);
      }
    });
    refresh(false);
    window.setInterval(()=>{if(!document.hidden)refresh(false)},60000);
  }
  async function getMarket(row){
    const market=row.market==='futures'?'futures':row.market==='spot'?'spot':null;
    if(!market)throw new Error('Automatic monitoring supports Binance Spot and USDⓈ-M Futures only.');
    if(!intervals.has(row.timeframe))throw new Error('Unsupported timeframe '+row.timeframe+'.');
    const base=market==='futures'?'https://fapi.binance.com':'https://api.binance.com';
    const path=market==='futures'?'/fapi/v1/klines':'/api/v3/klines';
    const start=Date.parse(row.filledAt||row.createdAt||row.signalTime||'');
    if(!Number.isFinite(start))throw new Error('Entry timestamp is missing.');
    const url=base+path+'?symbol='+encodeURIComponent(row.symbol)+'&interval='+encodeURIComponent(row.timeframe)+'&startTime='+start+'&limit=1000';
    const response=await fetch(url);if(!response.ok)throw new Error('Binance candle request failed ('+response.status+').');
    const raw=await response.json(),now=Date.now();
    const bars=raw.filter(k=>Number(k[6])<now).map(k=>({time:Number(k[0]),closeTime:Number(k[6]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
    if(!bars.length)throw new Error('No fully closed candles are available after entry.');
    const step=intervalMs[row.timeframe];
    if(step&&bars[0].time>start+step*1.5)throw new Error('History gap: Binance returned only recent candles, not the full period since entry. Decision paused to avoid missing an earlier stop/target.');
    const ticker=await fetch(base+(market==='futures'?'/fapi/v1/ticker/price':'/api/v3/ticker/price')+'?symbol='+encodeURIComponent(row.symbol));
    if(!ticker.ok)throw new Error('Live price request failed ('+ticker.status+').');
    const t=await ticker.json(),price=Number(t.price);
    if(!(price>0&&Number.isFinite(price)))throw new Error('Live price is invalid.');
    return {bars,price};
  }
  async function getLivePrice(row){
    const market=row.market==='futures'?'futures':row.market==='spot'?'spot':null;
    if(!market)throw new Error('Automatic monitoring supports Binance Spot and USDⓈ-M Futures only.');
    const base=market==='futures'?'https://fapi.binance.com':'https://api.binance.com';
    const response=await fetch(base+(market==='futures'?'/fapi/v1/ticker/price':'/api/v3/ticker/price')+'?symbol='+encodeURIComponent(row.symbol));
    if(!response.ok)throw new Error('Live price request failed ('+response.status+').');
    const data=await response.json(),price=Number(data.price);
    if(!(price>0&&Number.isFinite(price)))throw new Error('Live price is invalid.');
    return price;
  }
  function render(items){
    const root=$('trade-decision-list');if(!root)return;
    if(!items.length){root.innerHTML='<div class="trade-decision-empty">No open paper positions. Track a scanner setup or add a trade in Signals & Journal to receive ongoing decision guidance.</div>';return;}
    root.innerHTML=items.map(item=>{
      const r=item.row,d=item.decision, tone=d?.decision==='CLOSE'?'danger':d?.decision==='PROTECT'?'warning':d?.decision==='PARTIAL CLOSE'?'positive':d?.decision==='HOLD'?'positive':'neutral';
      const fillButton=r.entryType==='limit'&&!r.positionConfirmedAt&&d?.canConfirmFill?'<button class="secondary" data-trade-fill="'+escapeHtml(r.id)+'">Confirm actual limit fill</button>':'';
      const activateButton=r.entryType!=='limit'&&!r.positionConfirmedAt?'<button class="secondary" data-trade-activate="'+escapeHtml(r.id)+'">Confirm I opened this trade</button>':'';
      const closeButton=!r.positionConfirmedAt?'':'<button class="secondary" data-trade-close="'+escapeHtml(r.id)+'">Mark position manually closed</button>';
      return '<article class="trade-decision-card"><div class="trade-decision-card-top"><div><b>'+escapeHtml(r.symbol)+' · '+escapeHtml(r.timeframe)+'</b><small>'+escapeHtml(r.direction.toUpperCase())+' · '+escapeHtml(r.market||'market')+' · '+escapeHtml(r.entryType||'market')+' entry</small></div><span class="trade-decision-pill '+tone+'">'+escapeHtml(d?.decision||'WAIT')+'</span></div><h4>'+escapeHtml(d?.title||'WAIT · DATA CHECK')+'</h4><p>'+escapeHtml(d?.reason||item.error||'Decision unavailable.')+'</p><div class="trade-decision-levels"><span>Entry <b>'+fmt(r.entry)+'</b></span><span>Current <b>'+(item.price?fmt(item.price):'—')+'</b></span><span>SL <b>'+fmt(r.stop)+'</b></span><span>TP1 <b>'+fmt(r.tp1)+'</b></span><span>TP2 <b>'+fmt(r.tp2)+'</b></span><span>TP3 <b>'+fmt(r.tp3)+'</b></span></div>'+(item.error?'<small class="trade-decision-error">Data issue: '+escapeHtml(item.error)+'</small>':'')+'<div class="trade-decision-actions">'+fillButton+activateButton+closeButton+'</div><small class="trade-decision-updated">Checked '+escapeHtml(item.checkedAt||'')+' · advice only, not execution</small></article>';
    }).join('');
  }
  let running=false;
  async function refresh(manual){
    if(running)return;running=true;
    const status=$('trade-decision-status'),button=$('trade-decision-refresh');
    if(button)button.disabled=true;
    const rows=read(),open=rows.filter(r=>r.result==='open'&&r.reviewStatus!=='user_closed');
    if(!open.length){render([]);if(status)status.textContent='No open journal positions to monitor.';running=false;if(button)button.disabled=false;return;}
    const results=[];
    for(let i=0;i<open.length;i++){
      const row=rows.find(x=>x.id===open[i].id);if(status)status.textContent='Reviewing '+(i+1)+' of '+open.length+' · '+row.symbol+' '+row.timeframe;
      try{
        if(row.entryType!=='limit'&&!row.positionConfirmedAt){
          const price=await getLivePrice(row);
          const d={decision:'WAIT',code:'POSITION_CONFIRMATION_REQUIRED',title:'WAIT · CONFIRM OPEN POSITION',reason:'This is a saved scanner setup, not proof of an executed trade. Confirm that you actually opened the position and enter your average fill price before AI monitoring begins.'};
          results.push({row,decision:d,price,checkedAt:new Date().toLocaleTimeString()});continue;
        }
        const {bars,price}=await getMarket(row);
        if(row.entryType==='limit'&&!row.positionConfirmedAt){
          const touched=bars.some(b=>row.direction==='bullish'?b.low<=Number(row.entry):b.high>=Number(row.entry));
          const d=touched?{decision:'WAIT',code:'FILL_CONFIRMATION_REQUIRED',title:'WAIT · CONFIRM LIMIT FILL',reason:'Price traded through the limit level, but candle data cannot prove your order filled. Confirm the actual exchange fill and average price before monitoring exits.',canConfirmFill:true}:{decision:'WAIT',code:'LIMIT_NOT_TOUCHED',title:'WAIT · LIMIT NOT FILLED',reason:'The saved limit entry has not been touched by the available closed candles. Keep the order status under manual review.',canConfirmFill:false};
          results.push({row,decision:d,price,checkedAt:new Date().toLocaleTimeString()});continue;
        }
        if(!row.positionConfirmedAt){
          const d={decision:'WAIT',code:'POSITION_CONFIRMATION_REQUIRED',title:'WAIT · CONFIRM OPEN POSITION',reason:'This is a saved scanner setup, not proof of an executed trade. Confirm that you actually opened the position and enter your average fill price before AI monitoring begins.'};
          results.push({row,decision:d,price,checkedAt:new Date().toLocaleTimeString()});continue;
        }
        const decision=window.WavePilotTradeDecision.analyze(row,bars,price);
        if(decision.milestones)row.decisionMilestones=decision.milestones;
        if(decision.event)row.decisionLastEvent={type:decision.event.type,time:decision.event.time};
        row.decisionLastCheckedAt=new Date().toISOString();
        results.push({row,decision,price,checkedAt:new Date().toLocaleTimeString()});
      }catch(error){results.push({row,decision:{decision:'WAIT',title:'WAIT · DATA CHECK',reason:'Market data could not be verified. Do not rely on a stale decision.'},error:String(error.message||error),checkedAt:new Date().toLocaleTimeString()});}
      await new Promise(resolve=>setTimeout(resolve,120));
    }
    write(rows);render(results);
    if(status)status.textContent='Updated '+results.length+' open position(s) · '+new Date().toLocaleTimeString()+(manual?' · manual refresh':' · automatic refresh');
    running=false;if(button)button.disabled=false;
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();