(() => {
  const KEY = 'wavepilot.paper-journal.v1';
  const $ = id => document.getElementById(id);
  const intervals = new Set(['1m','3m','5m','15m','30m','1h','2h','4h','6h','8h','12h','1d','3d','1w','1M']);
  const MAX_CANDLE_PAGES = 100;
  const read = () => {
    try { const value = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(value) ? value : []; }
    catch { return []; }
  };
  const write = rows => {
    try { localStorage.setItem(KEY, JSON.stringify(rows)); return true; }
    catch (error) { console.warn('WavePilot historical review could not save:', error); return false; }
  };
  const pause = ms => new Promise(resolve => window.setTimeout(resolve, ms));
  const saveReviewUpdates = reviewedRows => {
    const latest = read();
    const fields = ['result','reviewStatus','reviewedAt','outcomeAt','assumedOutcomeAt','filledAt','fillPrice','fillAssumption','assumedLimitOutcome','note'];
    for (const updated of reviewedRows) {
      const current = latest.find(item => item.id === updated.id);
      if (!current || current.reviewStatus === 'user_closed' || current.result === 'manual_closed' ||
          (current.positionConfirmedAt && !updated.positionConfirmedAt)) continue;
      for (const field of fields) {
        if (Object.prototype.hasOwnProperty.call(updated,field)) current[field] = updated[field];
      }
    }
    return write(latest);
  };

  const getClosedCandles = async row => {
    const market = row.market === 'futures' ? 'futures' : row.market === 'spot' ? 'spot' : null;
    if (!market) throw new Error('This market is not supported by automatic review.');
    if (!intervals.has(row.timeframe)) throw new Error('Unsupported timeframe: ' + row.timeframe);
    if (!/^[A-Z0-9]{5,20}$/.test(String(row.symbol || ''))) throw new Error('Invalid Binance symbol.');
    const confirmedPosition = !!row.positionConfirmedAt;
    const start = Date.parse(confirmedPosition ? row.positionConfirmedAt : row.signalTime);
    if (!Number.isFinite(start) || row.signalTimeSource !== 'scanner_recorded_at')
      throw new Error('A confirmed scanner timestamp or actual position-fill timestamp is required before historical outcome review.');

    const base = market === 'futures'
      ? 'https://fapi.binance.com/fapi/v1/klines'
      : 'https://api.binance.com/api/v3/klines';
    const end = Date.now() - 1;
    let cursor = start + 1, pages = 0, previousClose = 0;
    const candles = [];

    while (cursor <= end && pages < MAX_CANDLE_PAGES) {
      const url = base + '?symbol=' + encodeURIComponent(row.symbol) +
        '&interval=' + encodeURIComponent(row.timeframe) +
        '&startTime=' + cursor + '&endTime=' + end + '&limit=1000';
      const response = await fetch(url);
      if (!response.ok) throw new Error('Binance data request failed (' + response.status + ').');
      const raw = await response.json();
      if (!Array.isArray(raw)) throw new Error('Binance returned an invalid candle response.');
      if (!raw.length) break;

      for (const k of raw) {
        const openTime = Number(k[0]), closeTime = Number(k[6]);
        if (!Number.isFinite(openTime) || !Number.isFinite(closeTime)) continue;
        if (openTime <= start || closeTime >= Date.now() || openTime <= previousClose) continue;
        const candle = {
          time: openTime, closeTime,
          open: Number(k[1]), high: Number(k[2]), low: Number(k[3]), close: Number(k[4])
        };
        if (![candle.open,candle.high,candle.low,candle.close].every(Number.isFinite) ||
            candle.high < Math.max(candle.open,candle.close,candle.low) ||
            candle.low > Math.min(candle.open,candle.close,candle.high))
          throw new Error('Binance returned an invalid OHLC candle.');
        candles.push(candle);
        previousClose = openTime;
      }

      const last = raw[raw.length - 1];
      const nextCursor = Number(last[6]) + 1;
      if (!Number.isFinite(nextCursor) || nextCursor <= cursor)
        throw new Error('Historical candle pagination did not advance safely.');
      cursor = nextCursor;
      pages++;
      if (raw.length < 1000) break;
      if (pages < MAX_CANDLE_PAGES) await pause(120);
    }

    if (pages >= MAX_CANDLE_PAGES && cursor <= end)
      throw new Error('Review range exceeds the safe 100,000-candle limit. Narrow the review period before retrying.');
    return candles;
  };

  const entryTouched = (row, candle) => row.direction === 'bullish'
    ? candle.low <= Number(row.entry)
    : candle.high >= Number(row.entry);

  const inspectOutcome = (row, candles, fromIndex = 0) => {
    const bullish = row.direction === 'bullish';
    for (let i = fromIndex; i < candles.length; i++) {
      const candle = candles[i];
      const stop = bullish ? candle.low <= Number(row.stop) : candle.high >= Number(row.stop);
      const tp1 = bullish ? candle.high >= Number(row.tp1) : candle.low <= Number(row.tp1);
      const tp2 = bullish ? candle.high >= Number(row.tp2) : candle.low <= Number(row.tp2);
      const tp3 = bullish ? candle.high >= Number(row.tp3) : candle.low <= Number(row.tp3);
      // Conservative OHLC rule: SL wins if SL and any target share a candle.
      if (stop) return {result:'sl',time:candle.time,note:'Automatic historical review: stop-loss was the first detected level. If a target was also inside the same candle, SL was prioritised.'};
      if (tp3) return {result:'tp3',time:candle.time,note:'Automatic historical review: TP3 was the first detected target level.'};
      if (tp2) return {result:'tp2',time:candle.time,note:'Automatic historical review: TP2 was the first detected target level.'};
      if (tp1) return {result:'tp1',time:candle.time,note:'Automatic historical review: TP1 was the first detected target level.'};
    }
    return null;
  };

  // Expose pure review helpers for deterministic regression tests.
  window.WavePilotJournalReview = {getClosedCandles,entryTouched,inspectOutcome};

  function install() {
    const panel = document.querySelector('.journal-panel');
    const list = $('journal-list');
    if (!panel || !list || $('journal-review-button')) return;
    const controls = document.createElement('div');
    controls.className = 'journal-review-controls';
    controls.innerHTML = '<button id="journal-review-button" class="primary" type="button">Review historical outcomes</button><span id="journal-review-status" role="status">Checks saved paper signals against all available closed Binance candles. No exchange orders are placed.</span>';
    list.parentNode.insertBefore(controls, list);
    $('journal-review-button').addEventListener('click', review);
    window.setTimeout(review, 1200);
    window.setInterval(() => { if (!document.hidden) review(); }, 60000);
  }

  let reviewing = false;
  async function review() {
    const button = $('journal-review-button'), status = $('journal-review-status');
    if (!button || !status || reviewing || button.disabled) return;
    const rows = read();
    const pending = rows.filter(row => row.result === 'open' && row.source === 'auto' &&
      row.signalTimeSource === 'scanner_recorded_at' && Number.isFinite(Date.parse(row.signalTime)) &&
      !['assumed_limit_fill','assumed_limit_outcome'].includes(row.reviewStatus));
    if (!pending.length) {
      status.textContent = 'No eligible open signals to review. New signals will appear here when saved.';
      return;
    }

    reviewing = true;
    button.disabled = true;
    let reviewed = 0, outcomes = 0, waiting = 0, errors = 0;
    try {
      for (let i = 0; i < pending.length; i++) {
        const row = rows.find(item => item.id === pending[i].id);
        if (!row) continue;
        status.textContent = 'Reviewing ' + (i + 1) + ' of ' + pending.length + ': ' + row.symbol + ' · ' + row.timeframe;
        try {
          const candles = await getClosedCandles(row);
          let outcome = null;
          if (row.entryType === 'limit' && !row.positionConfirmedAt) {
            const fillIndex = candles.findIndex(candle => entryTouched(row, candle));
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
            row.fillAssumption = 'candle_touch_estimate';
            // Ignore the fill candle: OHLC cannot prove whether entry or exit happened first.
            outcome = inspectOutcome(row, candles, fillIndex + 1);
            row.reviewedAt = new Date().toISOString();
            if (outcome) {
              row.assumedLimitOutcome = outcome.result;
              row.reviewStatus = 'assumed_limit_outcome';
              row.note = outcome.note + ' This is only an estimated outcome after a candle-touch fill assumption. A price touch does not prove an exchange fill; it is excluded from performance statistics until you confirm the actual fill.';
            } else {
              row.assumedLimitOutcome = null;
              row.reviewStatus = 'assumed_limit_fill';
              row.note = 'Historical review: the limit price was touched, but no TP or SL was reached in later fully closed candles. This is an assumed fill only; confirm the actual exchange fill before counting this setup in performance statistics.';
            }
            waiting++;
            reviewed++;
            continue;
          }

          row.filledAt = row.positionConfirmedAt || row.filledAt || row.createdAt;
          row.fillPrice = Number(row.actualEntry || row.entry);
          row.fillAssumption = null;
          row.assumedLimitOutcome = null;
          row.assumedOutcomeAt = null;
          outcome = inspectOutcome(row, candles, 0);
          row.reviewedAt = new Date().toISOString();
          row.reviewStatus = outcome ? 'outcome_found' : 'monitoring';
          if (outcome) {
            row.result = outcome.result;
            row.outcomeAt = new Date(outcome.time).toISOString();
            row.note = outcome.note + ' This is a first-hit paper outcome, not a realised P&L calculation.';
            outcomes++;
          } else {
            row.note = row.entryType === 'limit'
              ? 'Historical review: user-confirmed limit fill recorded; no TP or SL was reached in the fully closed candles available so far.'
              : 'Historical review: no TP or SL was reached in the fully closed candles available so far.';
            waiting++;
          }
          reviewed++;
        } catch (error) {
          row.reviewStatus = 'review_error';
          row.note = 'Historical review could not complete: ' + String(error.message || error);
          errors++;
        }
        await pause(180);
      }

      if (!saveReviewUpdates(pending.map(item => rows.find(row => row.id === item.id)).filter(Boolean))) {
        status.textContent = 'Review finished, but the browser could not save the results. Check site storage and retry.';
        return;
      }
      window.WavePilotJournal?.render();
      status.textContent = 'Review complete · ' + reviewed + ' checked · ' + outcomes +
        ' first-hit outcome(s) · ' + waiting + ' still pending · ' + errors + ' data error(s).';
    } finally {
      button.disabled = false;
      reviewing = false;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
