(() => {
  const KEY = 'wavepilot.paper-journal.v1';
  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const makeId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(16).slice(2));
  const read = () => {
    try { const value = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(value) ? value : []; }
    catch (error) { console.warn('WavePilot journal could not be read:', error); return []; }
  };
  const write = rows => {
    try { localStorage.setItem(KEY, JSON.stringify(rows)); return true; }
    catch (error) { alert('Could not save the journal in this browser. Check available site storage.'); return false; }
  };
  const price = value => Number(value).toLocaleString('en-US', {maximumFractionDigits: 8});
  const SEED_KEY = KEY + '.seeded.v1';
  const seedConfirmedTrades = () => {
    let alreadySeeded = false;
    try { alreadySeeded = localStorage.getItem(SEED_KEY) === '1'; }
    catch (error) { console.warn('WavePilot import migration could not be checked:', error); return; }
    if (alreadySeeded) return;
    const rows = read();
    const imports = [
      {id:'wp-import-signal-01-cfgusdt',signalNumber:1,symbol:'CFGUSDT',timeframe:'15m',market:'spot',direction:'bearish',entryType:'market',entry:0.0519,stop:0.0526,tp1:0.0512,tp2:0.0505,tp3:0.0499,result:'tp3',source:'manual_import',note:'Imported from the user-provided TradingView chart. Price moved below TP3; exact signal timestamp was not supplied.'},
      {id:'wp-import-signal-02-btcusdt',signalNumber:2,symbol:'BTCUSDT',timeframe:'15m',market:'spot',direction:'bearish',entryType:'market',entry:45987.63,stop:46313.33,tp1:45661.92,tp2:45336.22,tp3:45010.52,result:'tp3',source:'manual_import',note:'Imported from the user-provided TradingView chart. Price moved below TP3; exact signal timestamp was not supplied.'},
    ];
    let changed = false;
    for (const item of imports) {
      if (!rows.some(row => row.id === item.id ||
        (row.symbol === item.symbol && row.timeframe === item.timeframe && Number(row.entry) === item.entry && Number(row.stop) === item.stop))) {
        rows.push({...item,key:[item.symbol,item.timeframe,item.direction,item.entryType,item.entry,item.stop].join('|'),createdAt:new Date().toISOString()});
        changed = true;
      }
    }
    if (changed && !write(rows)) return;
    try { localStorage.setItem(SEED_KEY, '1'); }
    catch (error) { console.warn('WavePilot import migration marker could not be saved:', error); }
  };
  const migrateUnconfirmedLimitOutcomes = () => {
    const rows = read();
    let changed = false;
    for (const row of rows) {
      if (row.source !== 'auto' || row.entryType !== 'limit' || row.positionConfirmedAt ||
          row.reviewStatus !== 'outcome_found' || !['tp1','tp2','tp3','sl'].includes(row.result)) continue;
      row.assumedLimitOutcome = row.result;
      row.assumedOutcomeAt = row.outcomeAt || null;
      delete row.outcomeAt;
      row.result = 'open';
      row.reviewStatus = 'assumed_limit_outcome';
      row.fillAssumption = 'candle_touch_estimate';
      row.note = (row.note ? row.note + ' ' : '') +
        'Migrated as an estimated limit outcome: candle data cannot prove an exchange fill. This record is excluded from performance statistics until the actual fill is confirmed.';
      changed = true;
    }
    if (changed) write(rows);
  };
  const migrateKnownOpusdtLimitTest = () => {
    const rows = read();
    const row = rows.find(x => x.symbol === 'OPUSDT' && x.timeframe === '15m' && x.source === 'auto' && Number(x.stop) === 0.06033429);
    if (!row) return;
    // Always repair this known test row: an older cached reviewer may have stored a false MARKET SL outcome.
    const changed = row.entryType !== 'limit' || Number(row.entry) !== 0.06201429 ||
      Number(row.tp1) !== 0.06369429 || Number(row.tp2) !== 0.06537429 ||
      Number(row.tp3) !== 0.06705429 || row.result !== 'open' ||
      row.reviewStatus !== 'needs_timestamp_check' || row.signalTime != null ||
      row.filledAt != null || row.fillPrice != null || row.outcomeAt != null || row.reviewedAt != null;
    if (!changed) return;
    row.entryType = 'limit';
    row.entry = 0.06201429;
    row.tp1 = 0.06369429;
    row.tp2 = 0.06537429;
    row.tp3 = 0.06705429;
    row.limitTestMigrated = true;
    row.result = 'open';
    row.signalTime = null;
    row.signalTimeSource = null;
    row.filledAt = null;
    row.fillPrice = null;
    row.outcomeAt = null;
    row.reviewedAt = null;
    row.reviewStatus = 'needs_timestamp_check';
    row.note = 'OPUSDT 15m LIMIT paper test. The earlier MARKET SL result was discarded. Historical review is paused because the original signal timestamp has not been confirmed; the reported price touch is not proof of an exchange fill.';
    write(rows);
  };
  function render() {
    const rows = read();
    // Imported legacy examples are displayed for reference but excluded from live-test performance metrics.
    const measured = rows.filter(x => x.source !== 'manual_import');
    const verifiedRows = measured.filter(x => x.reviewStatus === 'outcome_found' && (x.source !== 'auto' || x.signalTimeSource === 'scanner_recorded_at') && (x.entryType !== 'limit' || !!x.positionConfirmedAt));
    const wins = verifiedRows.filter(x => ['tp1','tp2','tp3'].includes(x.result)).length;
    const losses = verifiedRows.filter(x => x.result === 'sl').length, closed = wins + losses;
    $('journal-total').textContent = measured.length;
    $('journal-wins').textContent = wins;
    $('journal-losses').textContent = losses;
    $('journal-winrate').textContent = closed ? (wins / closed * 100).toFixed(1) + '%' : '—';
    const root = $('journal-list');
    if (!rows.length) { root.className = 'journal-list empty-state'; root.textContent = 'No signals recorded yet. Valid scanner signals will be saved automatically.'; return; }
    root.className = 'journal-list';
    root.innerHTML = rows.slice().reverse().map(row => {
      const result = row.result || 'open';
      const origin = row.source === 'manual_import' ? 'MANUALLY IMPORTED · SIGNAL TIME NOT SUPPLIED' : row.source === 'auto' ? 'AUTO-RECORDED SIGNAL' : row.reviewStatus === 'needs_timestamp_check' ? 'MANUALLY TRACKED · TIME NOT CONFIRMED' : 'MANUALLY TRACKED';
      const assumedLimitOutcome = row.entryType === 'limit' && !row.positionConfirmedAt && row.reviewStatus === 'assumed_limit_outcome';
      const assumedLimitFill = row.entryType === 'limit' && !row.positionConfirmedAt && row.reviewStatus === 'assumed_limit_fill';
      const verified = row.reviewStatus === 'outcome_found' && (row.source !== 'auto' || row.signalTimeSource === 'scanner_recorded_at') && (row.entryType !== 'limit' || !!row.positionConfirmedAt);
      const outcomeLabel = assumedLimitOutcome ? ({tp1:'TP1 level after assumed fill',tp2:'TP2 level after assumed fill',tp3:'TP3 level after assumed fill',sl:'Stop level after assumed fill'})[row.assumedLimitOutcome] || 'Estimated outcome · fill unconfirmed' : assumedLimitFill ? 'Limit entry touched · fill confirmation required' : (row.reviewStatus === 'user_closed' || result === 'manual_closed') ? 'Position marked closed manually' : row.reviewStatus === 'needs_timestamp_check' ? 'Signal time required' : row.source === 'manual_import' ? 'Imported example · not verified' : (row.source === 'auto' && row.signalTimeSource !== 'scanner_recorded_at') ? 'Signal time required' : row.reviewStatus === 'waiting_for_limit' ? 'Waiting for limit entry' : verified ? ({tp1:'TP1 reached',tp2:'TP2 reached',tp3:'TP3 reached',sl:'Stop loss reached'})[result] || 'Outcome recorded' : row.reviewStatus === 'review_error' ? 'Review unavailable' : row.entryType === 'limit' && !row.filledAt ? 'Awaiting limit entry' : 'Monitoring · awaiting outcome';
      const outcomeTone = assumedLimitOutcome || assumedLimitFill || row.reviewStatus === 'waiting_for_limit' ? 'pending' : row.reviewStatus === 'user_closed' || result === 'manual_closed' ? 'neutral' : row.source === 'manual_import' || row.reviewStatus === 'needs_timestamp_check' || (row.source === 'auto' && row.signalTimeSource !== 'scanner_recorded_at') || row.reviewStatus === 'review_error' ? 'neutral' : verified && result === 'sl' ? 'loss' : verified && ['tp1','tp2','tp3'].includes(result) ? 'win' : 'monitoring';
      const outcomeMeta = assumedLimitOutcome || assumedLimitFill ? 'ASSUMED LIMIT FILL · EXCLUDED FROM STATS' : row.reviewStatus === 'user_closed' || result === 'manual_closed' ? 'USER-RECORDED · EXCHANGE CLOSE NOT VERIFIED' : verified ? 'BINANCE HISTORICAL DATA · FIRST HIT' : row.reviewStatus === 'needs_timestamp_check' || (row.source === 'auto' && row.signalTimeSource !== 'scanner_recorded_at') ? 'SIGNAL TIME NOT CONFIRMED · REVIEW PAUSED' : row.reviewStatus === 'review_error' ? 'DATA CHECK REQUIRED' : row.source === 'manual_import' ? 'MANUAL IMPORT · EXCLUDED FROM STATS' : 'AUTOMATIC MONITORING';
      return '<article class="journal-row"><div class="journal-row-top"><div><b>'+(row.signalNumber?'Signal #'+escapeHtml(row.signalNumber)+' · ':'')+escapeHtml(row.symbol)+' · '+escapeHtml(row.timeframe)+'</b><small>'+escapeHtml(row.direction.toUpperCase())+' · '+escapeHtml(row.entryType.toUpperCase())+' ENTRY · '+origin+'</small></div><button type="button" class="journal-remove" data-journal-remove="'+escapeHtml(row.id)+'" aria-label="Remove journal row">×</button></div><div class="journal-prices"><span>Entry <b>'+price(row.entry)+'</b></span><span>SL <b>'+price(row.stop)+'</b></span><span>TP1 <b>'+price(row.tp1)+'</b></span><span>TP2 <b>'+price(row.tp2)+'</b></span><span>TP3 <b>'+price(row.tp3)+'</b></span></div><div class="journal-outcome-card '+outcomeTone+'"><div class="journal-outcome-heading"><span>OBSERVED OUTCOME</span><span class="journal-outcome-source">'+escapeHtml(outcomeMeta)+'</span></div><div class="journal-outcome-main"><b>'+escapeHtml(outcomeLabel)+'</b><span class="journal-outcome-indicator">'+(assumedLimitOutcome || assumedLimitFill ? 'ESTIMATE' : row.reviewStatus === 'user_closed' || result === 'manual_closed' ? 'MANUAL' : verified ? 'VERIFIED' : row.reviewStatus === 'needs_timestamp_check' || (row.source === 'auto' && row.signalTimeSource !== 'scanner_recorded_at') ? 'ON HOLD' : row.reviewStatus === 'review_error' ? 'CHECK' : row.source === 'manual_import' ? 'UNVERIFIED' : 'LIVE CHECK')+'</span></div></div><small class="journal-note">'+escapeHtml(row.note || outcomeLabel)+'</small></article>';
    }).join('');
  }
  function addManualSetup(data, button) {
    const rows = read();
    const key = [data.symbol,data.timeframe,data.direction,data.entryType,data.entry,data.stop].join('|');
    if (rows.some(row => row.key === key || (row.symbol===data.symbol && row.timeframe===data.timeframe && row.market===data.market && row.direction===data.direction && Number(row.entry)===Number(data.entry) && Number(row.stop)===Number(data.stop)))) { if(button){button.textContent='✓ Already recorded';button.disabled=true;} return false; }
    rows.push({id:makeId(),key,symbol:data.symbol,timeframe:data.timeframe,market:data.market,direction:data.direction,entryType:data.entryType,entry:Number(data.entry),stop:Number(data.stop),tp1:Number(data.tp1),tp2:Number(data.tp2),tp3:Number(data.tp3),result:'open',source:'manual',createdAt:new Date().toISOString()});
    if (write(rows)) { render(); if(button){button.textContent='✓ Added to journal';button.disabled=true;} return true; }
    return false;
  }
  function trackSignal(data) {
    if (!data || !/^[A-Z0-9]{5,20}$/.test(String(data.symbol || '')) ||
        !['spot','futures'].includes(data.market) ||
        !['bullish','bearish'].includes(data.direction) ||
        !/^(1m|3m|5m|15m|30m|1h|2h|4h|6h|8h|12h|1d|3d|1w|1M)$/.test(String(data.timeframe || ''))) return false;
    const entryType = data.entryType === 'limit' ? 'limit' : 'market';
    const levels = [data.entry,data.stop,data.tp1,data.tp2,data.tp3].map(Number);
    if (levels.some(value => !Number.isFinite(value) || value <= 0)) return false;
    const [entry,stop,tp1,tp2,tp3] = levels;
    const ordered = data.direction === 'bullish'
      ? stop < entry && tp1 > entry && tp2 >= tp1 && tp3 >= tp2
      : stop > entry && tp1 < entry && tp2 <= tp1 && tp3 <= tp2;
    if (!ordered) return false;
    const rows = read();
    const key = ['auto',data.market,data.symbol,data.timeframe,data.direction,entryType,...levels].join('|');
    const duplicate = rows.some(row => row.source === 'auto' && (
      row.key === key ||
      (row.market === data.market && row.symbol === data.symbol && row.timeframe === data.timeframe &&
       row.direction === data.direction && (row.entryType || 'market') === entryType &&
       [row.entry,row.stop,row.tp1,row.tp2,row.tp3].map(Number).every((value,index) => value === levels[index]))
    ));
    if (duplicate) return false;
    const createdAt = new Date().toISOString();
    rows.push({id:makeId(),key,symbol:data.symbol,timeframe:data.timeframe,market:data.market,direction:data.direction,
      entryType,entry,stop,tp1,tp2,tp3,result:'open',source:'auto',createdAt,signalTime:createdAt,
      signalTimeSource:'scanner_recorded_at',
      signalCandleTime:data.signalCandleTime!=null&&Number.isFinite(Number(data.signalCandleTime))?Number(data.signalCandleTime):null,
      note:'Automatically saved when the scanner produced a valid setup. The recorded scan time is used as the historical review start.'});
    if (write(rows)) { render(); return true; }
    return false;
  }
  const validTimeframes = new Set(['1m','3m','5m','15m','30m','1h','2h','4h','6h','8h','12h','1d','3d','1w','1M']);
  const validResults = new Set(['open','tp1','tp2','tp3','sl','manual_closed']);
  const validReviewStates = new Set(['needs_timestamp_check','waiting_for_limit','monitoring','outcome_found','review_error','user_confirmed_fill','user_confirmed_position','user_closed','assumed_limit_fill','assumed_limit_outcome']);
  const dateOrNull = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
  const positiveOrNull = value => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;

  function sanitizeImportedRow(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const symbol = String(input.symbol || '').trim().toUpperCase();
    const timeframe = String(input.timeframe || '');
    const market = ['spot','futures','forex'].includes(input.market) ? input.market : null;
    const direction = ['bullish','bearish'].includes(input.direction) ? input.direction : null;
    const entryType = input.entryType == null ? 'market' : ['market','limit'].includes(input.entryType) ? input.entryType : null;
    const source = ['auto','manual','manual_import'].includes(input.source) ? input.source : null;
    const result = input.result == null ? 'open' : validResults.has(input.result) ? input.result : null;
    const levels = [input.entry,input.stop,input.tp1,input.tp2,input.tp3].map(Number);
    if (!/^[A-Z0-9]{5,20}$/.test(symbol) || !validTimeframes.has(timeframe) || !market || !direction || !entryType || !source || !result ||
        (source === 'auto' && !['spot','futures'].includes(market)) ||
        levels.some(value => !Number.isFinite(value) || value <= 0)) return null;
    const [entry,stop,tp1,tp2,tp3] = levels;
    const ordered = direction === 'bullish'
      ? stop < entry && tp1 > entry && tp2 >= tp1 && tp3 >= tp2
      : stop > entry && tp1 < entry && tp2 <= tp1 && tp3 <= tp2;
    if (!ordered) return null;
    const createdAt = dateOrNull(input.createdAt) || new Date().toISOString();
    const id = typeof input.id === 'string' && input.id.length > 0 && input.id.length <= 120 ? input.id : makeId();
    const key = typeof input.key === 'string' && input.key.length <= 240
      ? input.key : [symbol,timeframe,market,direction,entryType,entry,stop,tp1,tp2,tp3].join('|');
    const row = {id,key,symbol,timeframe,market,direction,entryType,entry,stop,tp1,tp2,tp3,result,source,createdAt,
      note:typeof input.note === 'string' ? input.note.slice(0,1000) : ''};
    const signalTime = dateOrNull(input.signalTime);
    if (signalTime) row.signalTime = signalTime;
    if (input.signalTimeSource === 'scanner_recorded_at') row.signalTimeSource = 'scanner_recorded_at';
    if (input.signalCandleTime != null && Number.isFinite(Number(input.signalCandleTime))) row.signalCandleTime = Number(input.signalCandleTime);
    if (validReviewStates.has(input.reviewStatus)) row.reviewStatus = input.reviewStatus;
    for (const field of ['reviewedAt','outcomeAt','assumedOutcomeAt','filledAt','positionConfirmedAt','updatedAt','liveObservedAt','liveStopObservedAt','decisionLastCheckedAt']) {
      const value = dateOrNull(input[field]); if (value) row[field] = value;
    }
    for (const field of ['fillPrice','actualEntry','trackerPrice','liveObservedPrice']) {
      const value = positiveOrNull(input[field]); if (value != null) row[field] = value;
    }
    if (input.fillAssumption === 'candle_touch_estimate') row.fillAssumption = input.fillAssumption;
    if (['tp1','tp2','tp3','sl'].includes(input.assumedLimitOutcome)) row.assumedLimitOutcome = input.assumedLimitOutcome;
    if (Array.isArray(input.liveObservedTargets)) row.liveObservedTargets = input.liveObservedTargets.filter(value => ['tp1','tp2','tp3'].includes(value));
    if (input.trackerError && typeof input.trackerError === 'string') row.trackerError = input.trackerError.slice(0,300);
    if (input.signalNumber != null && Number.isInteger(Number(input.signalNumber)) && Number(input.signalNumber) > 0) row.signalNumber = Number(input.signalNumber);
    if (input.decisionMilestones && typeof input.decisionMilestones === 'object') {
      row.decisionMilestones = {tp1:input.decisionMilestones.tp1===true,tp2:input.decisionMilestones.tp2===true};
    }
    if (input.decisionLastEvent && ['TP1','TP2','TP3','STOP'].includes(input.decisionLastEvent.type) && dateOrNull(input.decisionLastEvent.time)) {
      row.decisionLastEvent = {type:input.decisionLastEvent.type,time:input.decisionLastEvent.time};
    }
    if (row.source === 'auto' && row.entryType === 'limit' && !row.positionConfirmedAt &&
        row.reviewStatus === 'outcome_found' && ['tp1','tp2','tp3','sl'].includes(row.result)) {
      row.assumedLimitOutcome = row.result;
      row.assumedOutcomeAt = row.outcomeAt || null;
      delete row.outcomeAt;
      row.result = 'open';
      row.reviewStatus = 'assumed_limit_outcome';
      row.fillAssumption = 'candle_touch_estimate';
      row.note = (row.note ? row.note + ' ' : '') + 'Restored as an estimated limit outcome: a candle touch does not prove an exchange fill; confirm the actual fill before it can count in statistics.';
    }
    if (row.reviewStatus === 'outcome_found') {
      const reviewStart = Date.parse(row.positionConfirmedAt || row.signalTime || '');
      const outcomeTime = Date.parse(row.outcomeAt || '');
      const trustedScannerReview = row.source === 'auto' &&
        row.signalTimeSource === 'scanner_recorded_at' &&
        Number.isFinite(reviewStart) && Number.isFinite(outcomeTime) &&
        outcomeTime >= reviewStart &&
        ['tp1','tp2','tp3','sl'].includes(row.result);
      if (!trustedScannerReview) {
        row.result = 'open';
        row.reviewStatus = 'needs_timestamp_check';
        delete row.outcomeAt;
        row.note = (row.note ? row.note + ' ' : '') +
          'Restored outcome was not counted as verified because its automatic scanner and closed-candle review timestamps could not be validated.';
      }
    }
    return row;
  }

  function importBackupPayload(payload) {
    if (!payload || payload.schemaVersion !== 1 || !Array.isArray(payload.records))
      throw new Error('This is not a supported WavePilot journal backup.');
    if (payload.records.length > 10000) throw new Error('The backup contains too many records.');
    const rows = read();
    const ids = new Set(rows.map(row => row.id));
    const identities = new Set(rows.map(row => [row.symbol,row.timeframe,row.market,row.direction,row.entryType||'market',row.entry,row.stop,row.tp1,row.tp2,row.tp3].join('|')));
    let added = 0, skipped = 0;
    for (const input of payload.records) {
      const row = sanitizeImportedRow(input);
      if (!row) { skipped++; continue; }
      const identity = [row.symbol,row.timeframe,row.market,row.direction,row.entryType,row.entry,row.stop,row.tp1,row.tp2,row.tp3].join('|');
      if (ids.has(row.id) || identities.has(identity)) { skipped++; continue; }
      ids.add(row.id); identities.add(identity); rows.push(row); added++;
    }
    if (added && !write(rows)) throw new Error('The browser could not save the imported journal. Check available site storage.');
    if (added) render();
    return {added,skipped};
  }

  function exportBackup() {
    const payload = {app:'WavePilot AI',schemaVersion:1,exportedAt:new Date().toISOString(),records:read()};
    const blob = new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'wavepilot-journal-backup-'+new Date().toISOString().slice(0,10)+'.json';
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  $('journal-export')?.addEventListener('click',exportBackup);
  $('journal-import-trigger')?.addEventListener('click',()=>$('journal-import-file')?.click());
  $('journal-import-file')?.addEventListener('change',async event=>{
    const file=event.target.files?.[0]; if(!file)return;
    try {
      if(file.size>5*1024*1024)throw new Error('Backup file is larger than 5 MB.');
      const payload=JSON.parse(await file.text());
      const result=importBackupPayload(payload);
      alert('Journal backup imported: '+result.added+' added · '+result.skipped+' skipped (invalid or already present).');
    } catch(error) { alert('Could not import journal backup: '+String(error.message||error)); }
    finally { event.target.value=''; }
  });

  document.addEventListener('click', event => {
    const add = event.target.closest('[data-journal-add]');
    if (add) { const d=add.dataset; addManualSetup({symbol:d.symbol,timeframe:d.timeframe,market:d.market,direction:d.direction,entryType:d.entryType,entry:d.entry,stop:d.stop,tp1:d.tp1,tp2:d.tp2,tp3:d.tp3},add); }
    const remove = event.target.closest('[data-journal-remove]');
    if (remove && confirm('Remove this paper journal record?')) { write(read().filter(row => row.id !== remove.dataset.journalRemove)); render(); }
  });
  seedConfirmedTrades();
  // Remove the legacy OPUSDT demo row that was inserted by an earlier build,
  // but never confirmed as a user-created trade or exchange fill.
  const removeLegacyDemoSetup = () => {
    const rows = read();
    const kept = rows.filter(row => !(
      row.id === 'wp-opusdt-15m-limit-paper-test' ||
      row.limitTestMigrated === true ||
      (row.symbol === 'OPUSDT' && row.timeframe === '15m' &&
       Number(row.entry) === 0.06201429 && Number(row.stop) === 0.06033429 &&
       row.note && /OPUSDT 15m LIMIT paper test/i.test(row.note))
    ));
    if (kept.length !== rows.length) write(kept);
  };
  removeLegacyDemoSetup();
  migrateUnconfirmedLimitOutcomes();
  window.WavePilotJournal = {trackSignal,render,importBackupPayload,sanitizeImportedRow,exportBackup};
  render();
})();