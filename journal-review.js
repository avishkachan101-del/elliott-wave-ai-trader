(() => {
  const KEY = 'wavepilot.paper-journal.v1';
  const $ = id => document.getElementById(id);
  const intervals = new Set(['1m','3m','5m','15m','30m','1h','2h','4h','6h','8h','12h','1d','3d','1w','1M']);
  const fmt = n => Number(n).toLocaleString('en-US', {maximumFractionDigits: 8});
  const read = () => {
    try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch { return []; }
  };
  const write = rows => localStorage.setItem(KEY, JSON.stringify(rows));
  const getClosedCandles = async row => {
    const market = row.market === 'futures' ? 'futures' : row.market === 'spot' ? 'spot' : null;
    if (!market) throw new Error('This market is not supported by automatic review.');
    if (!intervals.has(row.timeframe)) throw new Error('Unsupported timeframe: ' + row.timeframe);
    const base = market === 'futures' ? 'https://fapi.binance.com/fapi/v1/klines' : 'https://api.binance.com/api/v3/klines';
    const start = Date.parse(row.signalTime);
    if (!Number.isFinite(start) || row.signalTimeSource !== 'scanner_recorded_at') throw new Error('A confirmed signal timestamp is required before historical outcome review.');
    const url = base + '?symbol=' + encodeURIComponent(row.symbol) + '&interval=' + encodeURIComponent(row.timeframe) + '&startTime=' + (start + 1) + '&limit=1000';
    const response = await fetch(url);
    if (!response.ok) throw new Error('Binance data request failed (' + response.status + ').');
    const raw = await response.json();
    const now = Date.now();
    return raw.filter(k => Number(k[6]) < now && Number(k[0]) > start).map(k => ({
      time: Number(k[0]), closeTime: Number(k[6]), open: Number(k[1]),
      high: Number(k[2]), low: Number(k[3]), close: Number(k[4])
    }));
  };
  const entryTouched = (row, candle) => row.direction === 'bullish'
    ? candle.low <= Number(row.entry)
    : candle.high >= Number(row.entry);
  const inspectOutcome = (row, candles, fromIndex) => {
    const bullish = row.direction === 'bullish';
    for (let i = fromIndex; i < candles.length; i++) {
      const c = candles[i];
      const sl = bullish ? c.low <= Number(row.stop) : c.high >= Number(row.stop);
      const t1 = bullish ? c.high >= Number(row.tp1) : c.low <= Number(row.tp1);
      const t2 = bullish ? c.high >= Number(row.tp2) : c.low <= Number(row.tp2);
      const t3 = bullish ? c.high >= Number(row.tp3) : c.low <= Number(row.tp3);
      // Conservative OHLC rule: if stop and any target occur in the same candle, count SL first.
      if (sl) return {result:'sl', time:c.time, note:'Automatic historical review: stop-loss was the first detected level. If a target was also inside the same candle, SL was prioritised.'};
      if (t3) return {result:'tp3', time:c.time, note:'Automatic historical review: TP3 was the first detected target level.'};
      if (t2) return {result:'tp2', time:c.time, note:'Automatic historical review: TP2 was the first detected target level.'};
      if (t1) return {result:'tp1', time:c.time, note:'Automatic historical review: TP1 was the first detected target level.'};
    }
    return null;
  };
  function install() {
    const panel = document.querySelector('.journal-panel');
    const list = $('journal-list');
    if (!panel || !list || $('journal-review-button')) return;
    const controls = document.createElement('div');
    controls.className = 'journal-review-controls';
    controls.innerHTML = '<button id="journal-review-button" class="primary" type="button">Review historical outcomes</button><span id="journal-review-status" role="status">Checks saved paper signals against closed Binance candles. No exchange orders are placed.</span>';
    list.parentNode.insertBefore(controls, list);
    $('journal-review-button').addEventListener('click', review);
    // Automatically check new/ongoing paper signals when the journal opens and while the tab stays visible.
    window.setTimeout(review, 1200);
    window.setInterval(() => { if (!document.hidden) review(); }, 60000);
  }
  async function review() {
    const button = $('journal-review-button'), status = $('journal-review-status');
    if (button.disabled) return;
    const rows = read();
    const pending = rows.filter(r => r.result === 'open' && r.source === 'auto' && r.signalTimeSource === 'scanner_recorded_at' && Number.isFinite(Date.parse(r.signalTime)));
    if (!pending.length) { status.textContent = 'No eligible open signals to review. New signals will appear here when saved.'; return; }
    button.disabled = true;
    let reviewed = 0, outcomes = 0, waiting = 0, errors = 0;
    for (let i = 0; i < pending.length; i++) {
      const row = rows.find(r => r.id === pending[i].id);
      status.textContent = 'Reviewing ' + (i + 1) + ' of ' + pending.length + ': ' + row.symbol + ' · ' + row.timeframe;
      try {
        const candles = await getClosedCandles(row);
        let outcome = null;
        let fillIndex = 0;
        if (row.entryType === 'limit') {
          fillIndex = candles.findIndex(c => entryTouched(row, c));
          if (fillIndex < 0) {
            row.reviewStatus = 'waiting_for_limit';
            row.reviewedAt = new Date().toISOString();
            row.note = 'Historical review: limit entry has not been touched by a fully closed candle yet.';
            waiting++;
            reviewed++;
            continue;
          }
          row.filledAt = new Date(candles[fillIndex].time).toISOString();
          row.fillPrice = Number(row.entry);
          // Ignore the fill candle for exits because OHLC cannot prove whether SL/TP happened before or after the fill.
          outcome = inspectOutcome(row, candles, fillIndex + 1);
        } else {
          row.filledAt = row.filledAt || row.createdAt;
          row.fillPrice = Number(row.entry);
          outcome = inspectOutcome(row, candles, 0);
        }
        row.reviewedAt = new Date().toISOString();
        row.reviewStatus = outcome ? 'outcome_found' : 'monitoring';
        if (outcome) {
          row.result = outcome.result;
          row.outcomeAt = new Date(outcome.time).toISOString();
          row.note = outcome.note + ' This is a first-hit paper outcome, not a realised P&L calculation.';
          outcomes++;
        } else {
          row.note = row.entryType === 'limit'
            ? 'Historical review: assumed limit fill recorded; no TP or SL was reached in the later fully closed candles.'
            : 'Historical review: no TP or SL was reached in the fully closed candles available so far.';
          waiting++;
        }
        reviewed++;
      } catch (error) {
        row.reviewStatus = 'review_error';
        row.note = 'Historical review could not complete: ' + String(error.message || error);
        errors++;
      }
      await new Promise(resolve => setTimeout(resolve, 180));
    }
    write(rows);
    window.WavePilotJournal?.render();
    status.textContent = 'Review complete · ' + reviewed + ' checked · ' + outcomes + ' first-hit outcome(s) · ' + waiting + ' still pending · ' + errors + ' data error(s).';
    button.disabled = false;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
