const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../wave-engine.js');
const { pivots } = global.window.WavePilotEngine;

function barsFromRanges(ranges) {
  return ranges.map((range, index) => ({
    time: 1700000000000 + index * 60000,
    open: 100,
    high: range.high,
    low: range.low,
    close: 100,
    volume: 1000
  }));
}

test('emits a pivot only when the full right-side confirmation window exists', () => {
  const bars = barsFromRanges([
    { high: 10, low: 5 },
    { high: 12, low: 4 },
    { high: 20, low: 3 },
    { high: 12, low: 4 },
    { high: 11, low: 5 }
  ]);

  const result = pivots(bars, 2);
  assert.ok(result.some(p => p.index === 2 && p.type === 'H' && p.price === 20));
  assert.ok(result.some(p => p.index === 2 && p.type === 'L' && p.price === 3));
  assert.ok(result.every(p => p.index >= 2 && p.index < bars.length - 2));
});

test('skips an outside-bar candle that is simultaneously a local high and low', () => {
  const bars = barsFromRanges([
    { high: 10, low: 5 },
    { high: 12, low: 4 },
    { high: 20, low: 1 },
    { high: 12, low: 4 },
    { high: 11, low: 5 }
  ]);

  assert.equal(pivots(bars, 2).some(p => p.index === 2), false);
});

test('collapses consecutive same-type highs to the more extreme high', () => {
  const bars = barsFromRanges([
    { high: 10, low: 1 },
    { high: 20, low: 2 },
    { high: 12, low: 3 },
    { high: 18, low: 4 },
    { high: 11, low: 5 },
    { high: 10, low: 6 },
    { high: 9, low: 7 }
  ]);

  const highs = pivots(bars, 1).filter(p => p.type === 'H');
  assert.equal(highs.length, 1);
  assert.equal(highs[0].index, 1);
  assert.equal(highs[0].price, 20);
});

test('collapses consecutive same-type lows to the more extreme low', () => {
  const bars = barsFromRanges([
    { high: 10, low: 10 },
    { high: 11, low: 5 },
    { high: 12, low: 8 },
    { high: 13, low: 7 },
    { high: 14, low: 9 },
    { high: 15, low: 11 }
  ]);

  const lows = pivots(bars, 1).filter(p => p.type === 'L');
  assert.equal(lows.length, 1);
  assert.equal(lows[0].index, 1);
  assert.equal(lows[0].price, 5);
});

test('keeps the earlier pivot when consecutive same-type pivots have equal prices', () => {
  const bars = barsFromRanges([
    { high: 10, low: 1 },
    { high: 20, low: 2 },
    { high: 12, low: 3 },
    { high: 20, low: 4 },
    { high: 11, low: 5 },
    { high: 10, low: 6 }
  ]);

  const highs = pivots(bars, 1).filter(p => p.type === 'H');
  assert.equal(highs.length, 1);
  assert.equal(highs[0].index, 1);
  assert.equal(highs[0].price, 20);
});
