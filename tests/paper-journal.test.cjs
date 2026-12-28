const test = require('node:test');
const assert = require('node:assert/strict');

const JOURNAL_KEY = 'wavepilot.paper-journal.v1';

function installJournalHarness() {
  const store = new Map();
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
      if (!elements.has(key)) elements.set(key,{textContent:'',innerHTML:'',className:'',disabled:false,dataset:{}});
      return elements.get(key);
    },
    addEventListener() {}
  };
  global.alert = () => {};
  delete require.cache[require.resolve('../signal-journal.js')];
  require('../signal-journal.js');
  return {store};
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
