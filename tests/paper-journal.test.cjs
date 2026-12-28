const test = require('node:test');
const assert = require('node:assert/strict');

const JOURNAL_KEY = 'wavepilot.paper-journal.v1';

function installJournalHarness(initialRows = []) {
  const store = new Map();
  if (initialRows.length) {
    store.set(JOURNAL_KEY,JSON.stringify(initialRows));
    store.set(JOURNAL_KEY+'.seeded.v1','1');
  }
  let id = 0;
  const elements = new Map();
  global.localStorage = {
    getItem: key => store.has(key) ? store.get(key) : null,
    setItem: (key,value) => store.set(key,String(value)),
    removeItem: key => store.delete(key)
  };
  global.window = {crypto:{randomUUID:()=> 'test-id-'+(++id)}};
  global.document = {
    getElementById(key) {
      if (!elements.has(key)) elements.set(key,{textContent:'',innerHTML:'',className:'',disabled:false,dataset:{},addEventListener(){},click(){}});
      return elements.get(key);
    },
    addEventListener() {}
  };
  global.alert = () => {};
  delete require.cache[require.resolve('../signal-journal.js')];
  require('../signal-journal.js');
  return {store,elements};
}

function installReviewHarness() {
  global.window = {setTimeout, setInterval, addEventListener() {}};
  global.document = {readyState:'loading',addEventListener() {},querySelector(){return null;},getElementById(){return null;},hidden:false};
  delete require.cache[require.resolve('../journal-review.js')];
  require('../journal-review.js');
  return global.window.WavePilotJournalReview;
}

test('paper journal records a valid LIMIT plan and rejects an exact duplicate', () => {
  const {store} = installJournalHarness();
  const data = {
    market:'spot',symbol:'BTCUSDT',timeframe:'15m',direction:'bullish',entryType:'limit',
    entry:100,stop:95,tp1:105,tp2:110,tp3:115,signalCandleTime:123456789
  };
  assert.equal(window.WavePilotJournal.trackSignal(data),true);
  assert.equal(window.WavePilotJournal.trackSignal(data),false);
  const rows = JSON.parse(store.get(JOURNAL_KEY));
  const row = rows.find(item => item.source === 'auto');
  assert.equal(row.entryType,'limit');
  assert.equal(row.signalCandleTime,123456789);
  assert.equal(rows.filter(item => item.source === 'auto').length,1);
});

test('paper journal rejects malformed or directionally invalid levels', () => {
  installJournalHarness();
  const data = {
    market:'spot',symbol:'BTCUSDT',timeframe:'1h',direction:'bullish',entryType:'market',
    entry:100,stop:105,tp1:110,tp2:115,tp3:120
  };
  assert.equal(window.WavePilotJournal.trackSignal(data),false);
  assert.equal(window.WavePilotJournal.trackSignal({...data,stop:95,tp1:90}),false);
});

test('one-time imported examples are not recreated after a user removes them', () => {
  const {store} = installJournalHarness();
  assert.equal(JSON.parse(store.get(JOURNAL_KEY)).filter(row => row.source === 'manual_import').length,2);
  store.set(JOURNAL_KEY,'[]');
  delete require.cache[require.resolve('../signal-journal.js')];
  require('../signal-journal.js');
  assert.deepEqual(JSON.parse(store.get(JOURNAL_KEY)),[]);
});

test('historical review gives stop-loss priority when SL and target share a candle', () => {
  const review = installReviewHarness();
  const result = review.inspectOutcome(
    {direction:'bullish',stop:95,tp1:105,tp2:110,tp3:115},
    [{time:1,open:100,high:116,low:94,close:112}]
  );
  assert.equal(result.result,'sl');
});

test('historical review identifies the furthest first target on a closed candle', () => {
  const review = installReviewHarness();
  const result = review.inspectOutcome(
    {direction:'bearish',stop:105,tp1:95,tp2:90,tp3:85},
    [{time:1,open:100,high:101,low:84,close:88}]
  );
  assert.equal(result.result,'tp3');
});

test('historical review paginates beyond the first 1000 Binance candles', async () => {
  const review = installReviewHarness();
  const now = Date.now();
  const start = now - 1006 * 60000;
  const all = Array.from({length:1002},(_,i)=>{
    const open = start + 60000 + i * 60000;
    return [open,'100','102','99','101','1',open+59999];
  });
  let calls = 0;
  global.fetch = async url => {
    calls++;
    const cursor = Number(new URL(url).searchParams.get('startTime'));
    return {ok:true,json:async()=>all.filter(row=>Number(row[0])>=cursor).slice(0,1000)};
  };
  const candles = await review.getClosedCandles({
    market:'spot',symbol:'BTCUSDT',timeframe:'1m',
    signalTime:new Date(start).toISOString(),signalTimeSource:'scanner_recorded_at'
  });
  assert.equal(calls,2);
  assert.equal(candles.length,1002);
  assert.ok(candles[0].time > start);
  assert.ok(candles.at(-1).closeTime < Date.now());
});

test('live tracker snapshots never overwrite historical outcome fields', () => {
  const store = new Map();
  global.localStorage = {getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,String(value))};
  global.window = {setInterval,addEventListener() {}};
  global.document = {readyState:'loading',addEventListener() {},getElementById(){return null;},hidden:false};
  delete require.cache[require.resolve('../signal-tracker.js')];
  require('../signal-tracker.js');
  const tracker = window.WavePilotSignalTracker;
  const row = {source:'auto',result:'open',direction:'bullish',entry:100,stop:95,tp1:105,tp2:110,tp3:115};
  tracker.liveSnapshot(row,112);
  assert.deepEqual(row.liveObservedTargets,['tp1','tp2']);
  assert.equal(row.result,'open');
  assert.equal(row.reviewStatus,undefined);
  assert.equal(tracker.statusFor(row).label,'PRICE OBSERVED AT TP2 LEVEL');
  tracker.liveSnapshot(row,94);
  assert.equal(row.result,'open');
  assert.equal(tracker.statusFor(row).label,'MULTIPLE LEVELS OBSERVED · ORDER UNKNOWN');
});

test('unconfirmed limit orders are not treated as live positions', () => {
  const store = new Map();
  global.localStorage = {getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,String(value))};
  global.window = {setInterval,addEventListener() {}};
  global.document = {readyState:'loading',addEventListener() {},getElementById(){return null;},hidden:false};
  delete require.cache[require.resolve('../signal-tracker.js')];
  require('../signal-tracker.js');
  const tracker = window.WavePilotSignalTracker;
  const row = {source:'auto',result:'open',entryType:'limit',direction:'bullish',entry:100,stop:95,tp1:105,tp2:110,tp3:115};
  assert.equal(tracker.statusFor(row).label,'LIMIT ENTRY · FILL NOT CONFIRMED');
});

test('unconfirmed limit outcomes are excluded from the journal win rate', () => {
  const row = {id:'limit-estimate',symbol:'BTCUSDT',timeframe:'15m',market:'spot',direction:'bullish',
    entryType:'limit',entry:100,stop:95,tp1:105,tp2:110,tp3:115,result:'open',assumedLimitOutcome:'tp1',fillAssumption:'candle_touch_estimate',filledAt:new Date().toISOString(),
    source:'auto',reviewStatus:'assumed_limit_outcome',signalTimeSource:'scanner_recorded_at',
    createdAt:new Date().toISOString(),note:'Estimated limit fill only.'};
  const {elements} = installJournalHarness([row]);
  assert.equal(elements.get('journal-wins').textContent,0);
  assert.equal(elements.get('journal-winrate').textContent,'—');
  assert.match(elements.get('journal-list').innerHTML,/ASSUMED LIMIT FILL · EXCLUDED FROM STATS/);
});

test('user-confirmed limit outcomes may enter the closed paper statistics', () => {
  const row = {id:'limit-confirmed',symbol:'BTCUSDT',timeframe:'15m',market:'spot',direction:'bullish',
    entryType:'limit',entry:100,stop:95,tp1:105,tp2:110,tp3:115,result:'tp1',
    source:'auto',reviewStatus:'outcome_found',signalTimeSource:'scanner_recorded_at',
    positionConfirmedAt:new Date().toISOString(),actualEntry:100,createdAt:new Date().toISOString()};
  const {elements} = installJournalHarness([row]);
  assert.equal(elements.get('journal-wins').textContent,1);
  assert.equal(elements.get('journal-winrate').textContent,'100.0%');
});

test('confirmed limit review begins after the actual fill timestamp', async () => {
  const review = installReviewHarness();
  const signalTime = Date.now()-3600000, fillTime = Date.now()-60000;
  let requestedStart = null;
  global.fetch = async url => {
    requestedStart = Number(new URL(url).searchParams.get('startTime'));
    return {ok:true,json:async()=>[]};
  };
  await review.getClosedCandles({
    market:'spot',symbol:'BTCUSDT',timeframe:'15m',
    signalTime:new Date(signalTime).toISOString(),signalTimeSource:'scanner_recorded_at',
    entryType:'limit',positionConfirmedAt:new Date(fillTime).toISOString()
  });
  assert.equal(requestedStart,fillTime+1);
});

test('journal backup import validates records and never duplicates existing setups', () => {
  const {store} = installJournalHarness();
  const record = {
    id:'backup-signal-1',symbol:'ETHUSDT',timeframe:'1h',market:'spot',direction:'bearish',entryType:'market',
    entry:3000,stop:3100,tp1:2900,tp2:2800,tp3:2700,result:'open',source:'auto',
    createdAt:new Date().toISOString(),signalTime:new Date().toISOString(),signalTimeSource:'scanner_recorded_at',
    note:'Backup record'
  };
  const result = window.WavePilotJournal.importBackupPayload({
    schemaVersion:1,records:[record,record,{...record,id:'bad',symbol:'<script>'}]
  });
  assert.deepEqual(result,{added:1,skipped:2});
  const rows = JSON.parse(store.get(JOURNAL_KEY));
  assert.equal(rows.filter(row=>row.id==='backup-signal-1').length,1);
  assert.equal(rows.find(row=>row.id==='backup-signal-1').note,'Backup record');
  assert.throws(()=>window.WavePilotJournal.importBackupPayload({schemaVersion:2,records:[]}));
});

test('journal backup rejects automatic Forex records without a Binance data source', () => {
  installJournalHarness();
  const invalid = {
    id:'forex-auto',symbol:'EURUSD',timeframe:'1h',market:'forex',direction:'bullish',entryType:'market',
    entry:1.1,stop:1.09,tp1:1.11,tp2:1.12,tp3:1.13,result:'open',source:'auto'
  };
  assert.equal(window.WavePilotJournal.sanitizeImportedRow(invalid),null);
});

test('legacy unconfirmed limit outcomes migrate to estimates and leave win-rate stats', () => {
  const legacy = {id:'legacy-limit',symbol:'BTCUSDT',timeframe:'15m',market:'spot',direction:'bullish',
    entryType:'limit',entry:100,stop:95,tp1:105,tp2:110,tp3:115,result:'tp1',
    source:'auto',reviewStatus:'outcome_found',signalTimeSource:'scanner_recorded_at',
    createdAt:new Date().toISOString(),outcomeAt:new Date().toISOString()};
  const {store,elements} = installJournalHarness([legacy]);
  const migrated = JSON.parse(store.get(JOURNAL_KEY))[0];
  assert.equal(migrated.result,'open');
  assert.equal(migrated.reviewStatus,'assumed_limit_outcome');
  assert.equal(migrated.assumedLimitOutcome,'tp1');
  assert.equal(elements.get('journal-wins').textContent,0);
  assert.match(elements.get('journal-list').innerHTML,/ASSUMED LIMIT FILL · EXCLUDED FROM STATS/);
});

test('restoring an older unconfirmed limit outcome converts it to an estimate', () => {
  installJournalHarness();
  const legacy = {id:'backup-legacy-limit',symbol:'BTCUSDT',timeframe:'15m',market:'spot',direction:'bullish',
    entryType:'limit',entry:100,stop:95,tp1:105,tp2:110,tp3:115,result:'tp1',
    source:'auto',reviewStatus:'outcome_found',signalTimeSource:'scanner_recorded_at',
    createdAt:new Date().toISOString(),outcomeAt:new Date().toISOString()};
  const result = window.WavePilotJournal.importBackupPayload({schemaVersion:1,records:[legacy]});
  assert.equal(result.added,1);
  const row = JSON.parse(localStorage.getItem(JOURNAL_KEY)).find(item=>item.id==='backup-legacy-limit');
  assert.equal(row.result,'open');
  assert.equal(row.reviewStatus,'assumed_limit_outcome');
  assert.equal(row.assumedLimitOutcome,'tp1');
});


test('backup import cannot promote unverified outcome claims into performance statistics', () => {
  installJournalHarness();
  const now = new Date().toISOString();
  const forgedAuto = {
    id:'forged-auto-outcome',symbol:'BTCUSDT',timeframe:'1h',market:'spot',direction:'bullish',entryType:'market',
    entry:100,stop:95,tp1:105,tp2:110,tp3:115,result:'tp1',source:'auto',
    signalTimeSource:'scanner_recorded_at',outcomeAt:now,reviewStatus:'outcome_found',createdAt:now
  };
  const forgedManual = {
    id:'forged-manual-outcome',symbol:'ETHUSDT',timeframe:'1h',market:'spot',direction:'bearish',entryType:'market',
    entry:200,stop:210,tp1:190,tp2:180,tp3:170,result:'tp1',source:'manual',
    signalTime:now,signalTimeSource:'scanner_recorded_at',outcomeAt:now,reviewStatus:'outcome_found',createdAt:now
  };
  const result = window.WavePilotJournal.importBackupPayload({
    schemaVersion:1,records:[forgedAuto,forgedManual]
  });
  assert.deepEqual(result,{added:2,skipped:0});
  const rows = JSON.parse(localStorage.getItem(JOURNAL_KEY));
  for (const id of ['forged-auto-outcome','forged-manual-outcome']) {
    const row = rows.find(item => item.id === id);
    assert.equal(row.result,'open');
    assert.equal(row.reviewStatus,'needs_timestamp_check');
    assert.equal(row.outcomeAt,undefined);
  }
  const elements = global.document;
  assert.equal(elements.getElementById('journal-wins').textContent,0);
  assert.equal(elements.getElementById('journal-winrate').textContent,'—');
});
