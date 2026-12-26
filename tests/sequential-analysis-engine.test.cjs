const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadEngine(pivots) {
  const window = { WavePilotSMC: {
    analyze: () => ({
      structure: 'BEARISH', bos: 'BEARISH', choch: null,
      swingHigh: { price: 99 }, swingLow: { price: 98 },
      liquidity: { sweptBuySide: false, sweptSellSide: false },
      orderBlock: null, fvg: null
    }),
    confirmedPivots: () => pivots
  }};
  vm.runInNewContext(fs.readFileSync('sequential-analysis-engine.js', 'utf8'), { window, Number, Math, Array, Object, Error });
  return window.WavePilotSequential;
}
function candles(count=250) {
  return Array.from({length:count}, (_,i) => ({
    time:i+1, open:100, high:101, low:99, close:100, volume:1000
  }));
}
const structuralPivots = [
  {index:210,type:'H',price:103},
  {index:215,type:'L',price:98},
  {index:220,type:'H',price:102},
  {index:225,type:'L',price:95},
  {index:230,type:'H',price:101.8},
  {index:235,type:'L',price:90}
];

test('limit plan uses structural stop and three separate swing targets', () => {
  const engine = loadEngine(structuralPivots);
  const result = engine.analyze({bars:candles(),symbol:'TESTUSDT',timeframe:'15m'});
  assert.ok(result.plan, result.reason);
  assert.equal(result.plan.stopSource, 'Confirmed swing high + ATR buffer');
  assert.ok(result.plan.stop > result.plan.entry, 'short stop must be above entry');
  assert.ok(result.plan.tp1 > result.plan.tp2 && result.plan.tp2 > result.plan.tp3, 'short targets must step down');
  const risk = result.plan.stop - result.plan.entry;
  assert.ok((result.plan.entry-result.plan.tp1)/risk >= 1);
  assert.ok((result.plan.entry-result.plan.tp2)/risk >= 2);
  assert.ok((result.plan.entry-result.plan.tp3)/risk >= 3);
  assert.equal(result.plan.provisional, false);
});

test('engine refuses to invent missing structural targets', () => {
  const engine = loadEngine(structuralPivots.slice(0,2));
  const result = engine.analyze({bars:candles(),symbol:'TESTUSDT',timeframe:'15m'});
  assert.equal(result.plan, null);
  assert.match(result.reason, /three distinct confirmed swing targets/i);
  assert.equal(result.stages[6].status, 'BLOCKED');
});
