(() => {
  const KEY = 'wavepilot.paper-journal.v1';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = value => Number(value).toLocaleString('en-US', {maximumFractionDigits:8});
  const read = () => {
    try { const rows = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(rows) ? rows : []; }
    catch { return []; }
  };
  const write = rows => {
    try { localStorage.setItem(KEY, JSON.stringify(rows)); return true; }
    catch (error) { console.warn('Signal Tracker storage error:', error); return false; }
  };
  const saveTrackerUpdates = updatedRows => {
    const latest = read();
    const fields = ['trackerPrice','updatedAt','trackerError','liveObservedTargets','liveStopObservedAt','liveObservedAt','liveObservedPrice'];
    for (const updated of updatedRows) {
      const current = latest.find(item => item.id === updated.id);
      if (!current || current.source !== 'auto' || current.result !== 'open' ||
          current.reviewStatus === 'user_closed' || current.reviewStatus === 'outcome_found') continue;
      for (const field of fields) {
        if (Object.prototype.hasOwnProperty.call(updated,field)) current[field] = updated[field];
      }
    }
    return write(latest);
  };
  let busy = false;

  async function fetchPrice(row) {
    if (!['spot','futures'].includes(row.market)) throw new Error('No live price feed configured for this market.');
    if (!/^[A-Z0-9]{5,20}$/.test(String(row.symbol || ''))) throw new Error('Invalid Binance symbol.');
    const base = row.market === 'futures'
      ? 'https://fapi.binance.com/fapi/v1/ticker/price'
      : 'https://api.binance.com/api/v3/ticker/price';
    const response = await fetch(base + '?symbol=' + encodeURIComponent(row.symbol));
    if (!response.ok) throw new Error('Binance price request failed: ' + response.status);
    const data = await response.json();
    const price = Number(data.price);
    if (!(price > 0 && Number.isFinite(price))) throw new Error('Invalid live price');
    return price;
  }

  function liveSnapshot(row, price) {
    const bullish = row.direction === 'bullish';
    const beyond = (level, target) => bullish ? (target ? price >= level : price <= level) : (target ? price <= level : price >= level);
    const targets = [
      ['tp1',Number(row.tp1)],['tp2',Number(row.tp2)],['tp3',Number(row.tp3)]
    ].filter(([,level]) => Number.isFinite(level) && level > 0 && beyond(level,true)).map(([name]) => name);
    const stop = Number(row.stop);
    const stopObserved = Number.isFinite(stop) && stop > 0 && beyond(stop,false);
    const existing = Array.isArray(row.liveObservedTargets) ? row.liveObservedTargets : [];
    const order = ['tp1','tp2','tp3'];
    row.liveObservedTargets = order.filter(name => existing.includes(name) || targets.includes(name));
    if (stopObserved && !row.liveStopObservedAt) row.liveStopObservedAt = new Date().toISOString();
    row.liveObservedAt = new Date().toISOString();
    row.liveObservedPrice = price;
  }

  function statusFor(row) {
    if (row.reviewStatus === 'user_closed' || row.result === 'manual_closed') {
      return {label:'POSITION MARKED CLOSED',tone:'pending',detail:'You marked this position as closed locally. WavePilot did not send or verify an exchange close order.'};
    }
    if (row.entryType === 'limit' && !row.positionConfirmedAt) {
      return {label:'LIMIT ENTRY · FILL NOT CONFIRMED',tone:'pending',
        detail:'A price touch does not prove a limit order filled. Confirm your actual exchange fill in AI Trade Decision before live position monitoring begins.'};
    }
    if (row.reviewStatus === 'outcome_found' && ['tp1','tp2','tp3','sl'].includes(row.result)) {
      const labels = {tp1:'HISTORICAL FIRST HIT · TP1',tp2:'HISTORICAL FIRST HIT · TP2',tp3:'HISTORICAL FIRST HIT · TP3',sl:'HISTORICAL FIRST HIT · STOP LOSS'};
      return {label:labels[row.result],tone:row.result==='sl'?'loss':'win',
        detail:'First level detected in fully closed Binance candles. This is a paper outcome, not proof of an exchange fill or realised P&L.'};
    }
    const targets = Array.isArray(row.liveObservedTargets) ? row.liveObservedTargets : [];
    if (row.liveStopObservedAt && targets.length) {
      return {label:'MULTIPLE LEVELS OBSERVED · ORDER UNKNOWN',tone:'pending',
        detail:'Separate live price snapshots have observed both stop and target levels. Snapshot monitoring cannot determine which level was reached first or prove an execution.'};
    }
    if (row.liveStopObservedAt) {
      return {label:'PRICE OBSERVED AT STOP LEVEL',tone:'loss',
        detail:'A periodic live-price snapshot was at or beyond the stop level. This does not prove a stop order filled or that SL was the first level reached.'};
    }
    const latest = targets.includes('tp3')?'tp3':targets.includes('tp2')?'tp2':targets.includes('tp1')?'tp1':null;
    if (latest) return {label:'PRICE OBSERVED AT '+latest.toUpperCase()+' LEVEL',tone:'win',
      detail:'A periodic live-price snapshot reached this target level. It is not a verified first-hit outcome or realised profit; historical closed-candle review is tracked separately.'};
    if (row.trackerError) return {label:'LIVE PRICE CHECK UNAVAILABLE',tone:'pending',detail:row.trackerError};
    return {label:'SIGNAL ACTIVE · AUTO MONITORING',tone:'active',
      detail:'Waiting for a live price snapshot at a TP or SL level. This monitor does not confirm exchange fills.'};
  }

  function render() {
    const root = $('signal-tracker-list');
    if (!root) return;
    const rows = read().filter(row => row.source === 'auto').slice().reverse();
    $('tracker-count').textContent = rows.length + ' SIGNALS';
    $('tracker-summary').textContent = rows.length + ' AI-generated setup(s) · live price snapshots and historical first-hit outcomes are shown separately';
    if (!rows.length) {
      root.className = 'empty-state';
      root.textContent = 'No AI-generated signals yet. When the scanner creates a valid BUY or SELL setup, it will appear here automatically.';
      return;
    }
    root.className = 'signal-tracker-list';
    root.innerHTML = rows.map(row => {
      const bullish = row.direction === 'bullish';
      const side = bullish ? 'BULLISH · BUY' : 'BEARISH · SELL';
      const state = statusFor(row);
      const price = Number(row.trackerPrice);
      const priceText = price > 0 ? fmt(price) : 'Waiting for live price…';
      const levels = [['ENTRY',row.entry],['STOP LOSS',row.stop],['TP1',row.tp1],['TP2',row.tp2],['TP3',row.tp3]];
      const time = row.signalTime || row.createdAt;
      return '<article class="tracker-card auto-tracker-card ' + (bullish ? 'bullish' : 'bearish') + '">' +
        '<div class="tracker-card-head"><div><b>' + esc(row.symbol) + ' · ' + esc(row.timeframe) + '</b><small>' + side + ' · ' + (row.market === 'futures' ? 'USDⓈ-M FUTURES' : 'BINANCE SPOT') + ' · AI GENERATED</small></div><span class="tracker-status ' + state.tone + '">' + esc(state.label) + '</span></div>' +
        '<div class="tracker-levels">' + levels.map(level => '<div><small>' + level[0] + '</small><b>' + fmt(level[1]) + '</b></div>').join('') + '</div>' +
        '<div class="tracker-live"><span>LIVE PRICE</span><b>' + priceText + '</b><span>' + (row.updatedAt ? 'Updated ' + new Date(row.updatedAt).toLocaleTimeString() : 'Checking…') + '</span></div>' +
        '<p class="tracker-auto-detail">' + esc(state.detail) + '</p>' +
        '<small class="tracker-footnote">Signal recorded ' + (time ? new Date(time).toLocaleString() : 'time unavailable') + '. Live checks are periodic snapshots. Historical first-hit review uses closed Binance candles; actual fills, fees and realised P/L may differ.</small>' +
      '</article>';
    }).join('');
  }

  async function refreshAll() {
    if (busy || document.hidden || !$('signal-tracker-list')) return;
    busy = true;
    try {
      const rows = read();
      let changed = false;
      for (const row of rows) {
        if (row.source !== 'auto' || row.result !== 'open' || row.reviewStatus === 'user_closed' ||
            row.reviewStatus === 'outcome_found' || (row.entryType === 'limit' && !row.positionConfirmedAt) ||
            !['spot','futures'].includes(row.market)) continue;
        try {
          const price = await fetchPrice(row);
          row.trackerPrice = price;
          row.updatedAt = new Date().toISOString();
          row.trackerError = '';
          liveSnapshot(row,price);
        } catch (error) {
          row.trackerError = String(error.message || error);
        }
        changed = true;
      }
      if (changed) saveTrackerUpdates(rows);
      render();
    } finally {
      busy = false;
    }
  }

  window.WavePilotSignalTracker = {liveSnapshot,statusFor};

  function install() {
    if (!$('signal-tracker-list')) return;
    render();
    refreshAll();
    window.setInterval(refreshAll,30000);
    window.addEventListener('storage',event=>{if(event.key===KEY){render();refreshAll();}});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',install);
  else install();
})();
