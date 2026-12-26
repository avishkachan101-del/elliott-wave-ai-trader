(() => {
  const KEY='wavepilot.paper-journal.v1';
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=v=>Number(v).toLocaleString('en-US',{maximumFractionDigits:8});
  const read=()=>{try{const v=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(v)?v:[]}catch{return[]}};
  const write=rows=>localStorage.setItem(KEY,JSON.stringify(rows));
  const id=()=>window.crypto?.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(16).slice(2);
  let busy=false;
  function priceStatus(row,price){
    const long=row.direction==='bullish',sl=Number(row.stop),t1=Number(row.tp1),t2=Number(row.tp2),t3=Number(row.tp3);
    if(row.result==='manual_closed'||row.reviewStatus==='user_closed')return ['CLOSED MANUALLY','neutral'];
    if(['tp1','tp2','tp3'].includes(row.result)&&row.reviewStatus==='outcome_found')return ['TP'+row.result.slice(2)+' HIT · HISTORICAL REVIEW','win'];
    if(row.result==='sl'&&row.reviewStatus==='outcome_found')return ['STOP LOSS HIT · HISTORICAL REVIEW','loss'];
    if(row.result!=='open')return ['CLOSED','neutral'];
    if(!row.positionConfirmedAt){
      const touched=row.entryType==='limit'&&(long?price<=Number(row.entry):price>=Number(row.entry));
      return touched?['ENTRY PRICE REACHED · CONFIRM FILL','pending']:row.entryType==='limit'?['WAITING FOR LIMIT ENTRY','pending']:['SIGNAL SAVED · CONFIRM ENTRY WHEN FILLED','pending'];
    }
    if(long?price<=sl:price>=sl)return ['STOP LOSS PRICE REACHED','loss'];
    if(long?price>=t3:price<=t3)return ['TP3 PRICE REACHED','win'];
    if(long?price>=t2:price<=t2)return ['TP2 PRICE REACHED','win'];
    if(long?price>=t1:price<=t1)return ['TP1 PRICE REACHED','win'];
    return ['POSITION ACTIVE · MONITORING','active'];
  }
  async function getPrice(row){
    if(!['spot','futures'].includes(row.market))throw Error('Automatic live price tracking is available for Binance Spot and USDⓈ-M Futures only.');
    const base=row.market==='futures'?'https://fapi.binance.com/fapi/v1/ticker/price':'https://api.binance.com/api/v3/ticker/price';
    const r=await fetch(base+'?symbol='+encodeURIComponent(row.symbol));if(!r.ok)throw Error('Binance price request failed ('+r.status+').');
    const d=await r.json(),p=Number(d.price);if(!(p>0&&Number.isFinite(p)))throw Error('Invalid market price.');return p;
  }
  function render(){
    const root=$('signal-tracker-list');if(!root)return;
    const rows=read().slice().reverse();
    $('tracker-count').textContent=rows.length;
    if(!rows.length){root.className='empty-state';root.textContent='No signals uploaded yet. Add a signal above or generate one in Signals & Journal.';return;}
    root.className='signal-tracker-list';
    root.innerHTML=rows.map(row=>{
      const live=Number(row.trackerPrice),hasPrice=live>0;
      const [status,tone]=hasPrice?priceStatus(row,live):row.reviewStatus==='outcome_found'?(row.result==='sl'?['STOP LOSS HIT · HISTORICAL REVIEW','loss']:['TP'+String(row.result).replace('tp','')+' HIT · HISTORICAL REVIEW','win']):row.reviewStatus==='waiting_for_limit'?['WAITING FOR LIMIT ENTRY','pending']:row.reviewStatus==='review_error'?['DATA CHECK REQUIRED','neutral']:['WAITING FOR PRICE CHECK','pending'];
      const confirmed=!!row.positionConfirmedAt,closed=row.result==='manual_closed'||row.reviewStatus==='user_closed'||row.reviewStatus==='outcome_found';
      const marketLabel=row.market==='futures'?'USDⓈ-M Futures':row.market==='forex'?'Forex':'Binance Spot';
      return '<article class="tracker-card"><div class="tracker-card-head"><div><b>'+esc(row.symbol)+' · '+esc(row.timeframe)+'</b><small>'+esc(row.direction.toUpperCase())+' · '+esc(marketLabel)+' · '+esc((row.entryType||'market').toUpperCase())+' ENTRY</small></div><span class="tracker-status '+tone+'">'+esc(status)+'</span></div><div class="tracker-levels"><div><small>ENTRY</small><b>'+fmt(row.entry)+'</b></div><div><small>STOP LOSS</small><b>'+fmt(row.stop)+'</b></div><div><small>TP1</small><b>'+fmt(row.tp1)+'</b></div><div><small>TP2</small><b>'+fmt(row.tp2)+'</b></div><div><small>TP3</small><b>'+fmt(row.tp3)+'</b></div></div><div class="tracker-live"><span>Latest price</span><b>'+(hasPrice?fmt(live):'—')+'</b><span>'+(row.updatedAt?'Checked '+new Date(row.updatedAt).toLocaleTimeString():'Not checked yet')+'</span></div><div class="tracker-actions">'+(!confirmed&&!closed?'<button class="primary" data-tracker-confirm="'+esc(row.id)+'">Confirm Entry Filled</button>':'')+(!closed&&confirmed?'<button class="secondary" data-tracker-close="'+esc(row.id)+'">Mark Closed</button>':'')+'<button class="secondary" data-tracker-refresh="'+esc(row.id)+'">Refresh Price</button><button class="tracker-remove" data-tracker-delete="'+esc(row.id)+'">Remove</button></div><small class="tracker-footnote">'+(row.reviewStatus==='outcome_found'?'Outcome checked against closed Binance candles.': 'Live price status is a price-level alert, not proof of exchange execution. Confirm fills and closes manually.')+'</small></article>';
    }).join('');
  }
  async function refreshOne(rowId){
    const rows=read(),row=rows.find(x=>x.id===rowId);if(!row)return;
    try{row.trackerPrice=await getPrice(row);row.updatedAt=new Date().toISOString();row.trackerError='';}
    catch(e){row.trackerError=String(e.message||e);}
    write(rows);render();
  }
  async function refreshAll(){
    if(busy||document.hidden||!$('signal-tracker'))return;busy=true;
    const rows=read(),pending=rows.filter(r=>r.result==='open'&&r.market!=='forex');
    for(const row of pending){try{row.trackerPrice=await getPrice(row);row.updatedAt=new Date().toISOString();row.trackerError='';}catch(e){row.trackerError=String(e.message||e);}await new Promise(r=>setTimeout(r,120));}
    write(rows);render();busy=false;
  }
  function install(){
    const form=$('tracker-upload-form');if(!form)return;
    form.addEventListener('submit',e=>{
      e.preventDefault();
      const data={symbol:$('tracker-symbol').value.trim().toUpperCase(),market:$('tracker-market').value,timeframe:$('tracker-time').value,direction:$('tracker-side').value,entryType:$('tracker-entry-type').value,entry:Number($('tracker-entry').value),stop:Number($('tracker-stop').value),tp1:Number($('tracker-tp1').value),tp2:Number($('tracker-tp2').value),tp3:Number($('tracker-tp3').value)};
      if(!/^[A-Z0-9]{3,24}$/.test(data.symbol)||![data.entry,data.stop,data.tp1,data.tp2,data.tp3].every(v=>Number.isFinite(v)&&v>0)){alert('Please enter a valid instrument and all five positive price levels.');return;}
      const long=data.direction==='bullish',valid=long?(data.stop<data.entry&&data.tp1>data.entry&&data.tp2>data.tp1&&data.tp3>data.tp2):(data.stop>data.entry&&data.tp1<data.entry&&data.tp2<data.tp1&&data.tp3<data.tp2);
      if(!valid){alert('Price levels do not match the selected BUY/SELL direction. Check Entry, Stop Loss and TP order.');return;}
      const rows=read();rows.push({...data,id:id(),key:'manual-upload|'+id(),result:'open',source:'manual_upload',createdAt:new Date().toISOString(),note:'Signal manually uploaded to Signal Tracker. Confirm actual fill before position monitoring.'});
      write(rows);form.reset();$('tracker-market').value='spot';$('tracker-side').value='bullish';$('tracker-entry-type').value='market';render();refreshAll();
    });
    $('tracker-refresh-all').addEventListener('click',refreshAll);
    document.addEventListener('click',e=>{
      const confirmBtn=e.target.closest('[data-tracker-confirm]'),closeBtn=e.target.closest('[data-tracker-close]'),del=e.target.closest('[data-tracker-delete]'),refresh=e.target.closest('[data-tracker-refresh]');
      if(confirmBtn){const rows=read(),row=rows.find(x=>x.id===confirmBtn.dataset.trackerConfirm);if(!row)return;const value=prompt('Enter your actual average fill price:',String(row.entry));const p=Number(value);if(value===null||!(p>0&&Number.isFinite(p)))return;row.actualEntry=p;row.fillPrice=p;row.positionConfirmedAt=new Date().toISOString();row.filledAt=row.positionConfirmedAt;row.reviewStatus='user_confirmed_position';write(rows);refreshOne(row.id);}
      if(closeBtn){const rows=read(),row=rows.find(x=>x.id===closeBtn.dataset.trackerClose);if(!row||!confirm('Mark this trade as manually closed? This does not close an exchange order.'))return;row.result='manual_closed';row.reviewStatus='user_closed';row.userClosedAt=new Date().toISOString();write(rows);render();}
      if(del&&confirm('Remove this signal from the local tracker?')){write(read().filter(x=>x.id!==del.dataset.trackerDelete));render();}
      if(refresh)refreshOne(refresh.dataset.trackerRefresh);
    });
    render();refreshAll();window.setInterval(refreshAll,30000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();