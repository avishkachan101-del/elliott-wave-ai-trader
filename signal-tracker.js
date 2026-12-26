(() => {
  const KEY = 'wavepilot.paper-journal.v1';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = value => Number(value).toLocaleString('en-US', { maximumFractionDigits: 8 });
  const read = () => {
    try { const rows = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(rows) ? rows : []; }
    catch { return []; }
  };
  const write = rows => { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch (e) { console.warn('Signal Tracker storage error', e); } };
  let busy = false;

  function getOutcome(row, price) {
    const long = row.direction === 'bullish';
    const stop = Number(row.stop), t1 = Number(row.tp1), t2 = Number(row.tp2), t3 = Number(row.tp3);
    if (row.result === 'sl' || row.result === 'tp1' || row.result === 'tp2' || row.result === 'tp3') return row.result;
    if (long ? price <= stop : price >= stop) return 'sl';
    if (long ? price >= t3 : price <= t3) return 'tp3';
    if (long ? price >= t2 : price <= t2) return 'tp2';
    if (long ? price >= t1 : price <= t1) return 'tp1';
    return 'open';
  }

  async function fetchPrice(row) {
    if (!['spot','futures'].includes(row.market)) throw new Error('No live price feed configured for this market.');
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

  function statusFor(row) {
    const outcome = row.result || 'open';
    if (outcome === 'tp3') return { label: 'TP3 HIT · 100% TARGETS ACHIEVED', tone: 'win', detail: 'All three take-profit targets were reached. Gross target return: ' + grossReturn(row).toFixed(2) + '% (before fees, slippage and funding).' };
    if (outcome === 'tp2') return { label: 'TP2 HIT · 2 OF 3 TARGETS', tone: 'win', detail: 'Second take-profit target reached. Monitoring final target.' };
    if (outcome === 'tp1') return { label: 'TP1 HIT · 1 OF 3 TARGETS', tone: 'win', detail: 'First take-profit target reached. Monitoring remaining targets.' };
    if (outcome === 'sl') return { label: 'STOP LOSS HIT', tone: 'loss', detail: 'The observed market price reached the stop-loss level.' };
    if (row.trackerError) return { label: 'LIVE PRICE CHECK UNAVAILABLE', tone: 'pending', detail: row.trackerError };
    return { label: 'SIGNAL ACTIVE · AUTO MONITORING', tone: 'active', detail: 'Waiting for TP or SL price levels.' };
  }

  function grossReturn(row) {
    const entry = Number(row.entry), target = Number(row.tp3);
    if (!(entry > 0)) return 0;
    return Math.abs((target - entry) / entry * 100);
  }

  function render() {
    const root = $('signal-tracker-list');
    if (!root) return;
    const rows = read().filter(row => row.source === 'auto').slice().reverse();
    $('tracker-count').textContent = rows.length + ' SIGNALS';
    $('tracker-summary').textContent = rows.length + ' AI-generated signal(s) · automatic price monitoring';
    if (!rows.length) {
      root.className = 'empty-state';
      root.textContent = 'No AI-generated signals yet. When the scanner creates a valid BUY or SELL signal, it will appear here automatically.';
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
      return '<article class="tracker-card auto-tracker-card ' + (bullish ? 'bullish' : 'bearish') + '">' +
        '<div class="tracker-card-head"><div><b>' + esc(row.symbol) + ' · ' + esc(row.timeframe) + '</b><small>' + side + ' · ' + (row.market === 'futures' ? 'USDⓈ-M FUTURES' : 'BINANCE SPOT') + ' · AI GENERATED</small></div><span class="tracker-status ' + state.tone + '">' + esc(state.label) + '</span></div>' +
        '<div class="tracker-levels">' + levels.map(level => '<div><small>' + level[0] + '</small><b>' + fmt(level[1]) + '</b></div>').join('') + '</div>' +
        '<div class="tracker-live"><span>LIVE PRICE</span><b>' + priceText + '</b><span>' + (row.updatedAt ? 'Updated ' + new Date(row.updatedAt).toLocaleTimeString() : 'Checking…') + '</span></div>' +
        '<p class="tracker-auto-detail">' + esc(state.detail) + '</p>' +
        '<small class="tracker-footnote">Signal generated ' + new Date(row.signalTime || row.createdAt).toLocaleString() + '. Price-level monitoring only; actual fills, fees and realized P/L may differ.</small>' +
      '</article>';
    }).join('');
  }

  async function refreshAll() {
    if (busy || document.hidden || !$('signal-tracker')) return;
    busy = true;
    const rows = read();
    let changed = false;
    for (const row of rows) {
      if (row.source !== 'auto' || !['open','tp1','tp2'].includes(row.result) || !['spot','futures'].includes(row.market)) continue;
      try {
        const price = await fetchPrice(row);
        row.trackerPrice = price;
        row.updatedAt = new Date().toISOString();
        row.trackerError = '';
        const outcome = getOutcome(row, price);
        if (outcome === 'tp1' || outcome === 'tp2') {
          const rank = {tp1:1,tp2:2,tp3:3};
          if ((rank[outcome] || 0) > (rank[row.maxTargetReached] || 0)) row.maxTargetReached = outcome;
        } else if (outcome === 'tp3' || outcome === 'sl') {
          row.result = outcome;
          row.reviewStatus = 'live_price_target_reached';
          row.outcomeAt = row.updatedAt;
          row.outcomePrice = price;
        }
      } catch (error) {
        row.trackerError = String(error.message || error);
      }
      changed = true;
    }
    if (changed) write(rows);
    render();
    busy = false;
  }

  function install() {
    if (!$('signal-tracker-list')) return;
    render();
    refreshAll();
    window.setInterval(refreshAll, 30000);
    window.addEventListener('storage', event => { if (event.key === KEY) { render(); refreshAll(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
