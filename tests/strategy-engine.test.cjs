const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
global.document = {addEventListener(){},getElementById(){return null;}};
require('../smc-engine.js');
require('../strategy-engine.js');
const strategies = global.window.WavePilotStrategies;

function flatBars(count=260) {
  return Array.from({length:count},(_,i)=>({
    time:1700000000000+i*60000,open:100,high:101,low:99,close:100,volume:1000
  }));
}

test('unified selector returns WAIT when no independent strategy has a setup', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.equal(report.selector.decision,'WAIT');
  assert.equal(report.selector.selected,null);
  assert.equal(report.directionalEvidence.bullish,0);
  assert.equal(report.directionalEvidence.bearish,0);
  assert.equal(report.smc.candidate,null);
});

test('unified selector requires at least 220 valid closed candles', () => {
  assert.throws(()=>strategies.analyze(flatBars(100)),/220 closed candles/);
});

test('selector exposes independent evidence families rather than raw indicator count', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.deepEqual(report.directionalEvidence.bullishFamilies,[]);
  assert.deepEqual(report.directionalEvidence.bearishFamilies,[]);
  assert.deepEqual(report.selector.agreementFamilies,[]);
});

test('selector rejects malformed OHLC candles instead of scoring corrupt data', () => {
  const bars=flatBars();
  bars[240]={...bars[240],high:90};
  assert.throws(()=>strategies.analyze(bars,null),/Invalid OHLCV candle/);
});

test('selector rejects duplicate or out-of-order candle timestamps', () => {
  const bars=flatBars();
  bars[240]={...bars[240],time:bars[239].time};
  assert.throws(()=>strategies.analyze(bars,null),/strictly chronological/);
});
