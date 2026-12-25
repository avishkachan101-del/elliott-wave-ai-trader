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
