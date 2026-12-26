const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../smc-engine.js');
const smc = global.window.WavePilotSMC;

function flatBars(count=260) {
  return Array.from({length:count},(_,i)=>({
    time:1700000000000+i*60000,open:100,high:101,low:99,close:100,volume:1000
  }));
}

test('SMC scanner returns a structured WAIT-compatible report on a flat market', () => {
  const report=smc.analyze(flatBars());
  assert.equal(report.candlesUsed,260);
  assert.equal(report.candidate,null);
  assert.equal(report.bos,null);
  assert.equal(report.choch,null);
  assert.equal(report.liquidity.sweptSellSide,false);
  assert.equal(report.liquidity.sweptBuySide,false);
  assert.ok(Number.isFinite(report.equilibrium));
});

test('SMC scanner requires a sufficient closed-candle sample', () => {
  assert.throws(()=>smc.analyze(flatBars(100)),/220 closed candles/);
});

test('confirmed pivots are emitted only after right-side confirmation candles exist', () => {
  const bars=flatBars(30);
  bars[15]={...bars[15],high:110,low:99};
  const pivots=smc.confirmedPivots(bars,3);
  assert.ok(pivots.some(p=>p.index===15&&p.type==='H'));
  assert.ok(pivots.every(p=>p.index<=bars.length-4));
});

function structuredBars(lastClose=100,lastHigh=102,lastLow=96) {
  const bars=flatBars(260);
  const pivots=[
    [230,'H',110],[235,'L',95],[240,'H',115],[245,'L',98]
  ];
  for(const [index,type,price] of pivots){
    if(type==='H') bars[index]={...bars[index],high:price};
    else bars[index]={...bars[index],low:price};
  }
  bars[258]={...bars[258],open:100,high:102,low:99,close:100};
  bars[259]={...bars[259],open:100,high:lastHigh,low:lastLow,close:lastClose};
  return bars;
}

test('bullish swing structure followed by a confirmed close below the latest swing low is bearish CHoCH, not BOS', () => {
  const report=smc.analyze(structuredBars(97,101,96));
  assert.equal(report.structure,'BULLISH');
  assert.equal(report.swingHigh.price,115);
  assert.equal(report.swingLow.price,98);
  assert.equal(report.bos,null);
  assert.equal(report.choch,'BEARISH');
  assert.ok(report.signals.some(s=>s.id==='change-of-character'&&s.direction==='bearish'));
});

test('bullish continuation close above the latest swing high is bullish BOS, not CHoCH', () => {
  const report=smc.analyze(structuredBars(116,117,99));
  assert.equal(report.structure,'BULLISH');
  assert.equal(report.bos,'BULLISH');
  assert.equal(report.choch,null);
});

test('SMC rejects malformed OHLCV candles instead of silently dropping them', () => {
  const bars=flatBars();
  bars[240]={...bars[240],high:90};
  assert.throws(()=>smc.analyze(bars),/Invalid OHLCV candle/);
});

test('SMC rejects duplicate or out-of-order timestamps', () => {
  const bars=flatBars();
  bars[240]={...bars[240],time:bars[239].time};
  assert.throws(()=>smc.analyze(bars),/strictly chronological/);
});

test('flat candles do not create displacement FVGs or order blocks', () => {
  const report=smc.analyze(flatBars());
  assert.equal(report.fvg,null);
  assert.equal(report.orderBlock,null);
  assert.equal(report.candidate,null);
});

test('ATR is finite and positive for a non-zero range sample', () => {
  const value=smc.atr(flatBars());
  assert.ok(Number.isFinite(value));
  assert.ok(value>0);
});

test('pivot detector rejects invalid depth', () => {
  assert.throws(()=>smc.confirmedPivots(flatBars(30),0),/positive integer/);
});

test('consecutive same-side pivots are normalized before classifying swing structure', () => {
  const bars=flatBars(260);
  const pivots=[
    [230,'H',110],[235,'L',95],[240,'H',120],[245,'H',115],[250,'L',97]
  ];
  for(const [index,type,price] of pivots){
    if(type==='H') bars[index]={...bars[index],high:price};
    else bars[index]={...bars[index],low:price};
  }
  const report=smc.analyze(bars);
  assert.equal(report.structure,'BULLISH');
  assert.equal(report.swingHigh.price,120);
  assert.equal(report.swingLow.price,97);
});
