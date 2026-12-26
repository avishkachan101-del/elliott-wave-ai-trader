const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
const engine=require('../harmonic-engine.js');

function fixture(direction='bullish'){
  const prices=direction==='bullish'?[100,120,107.6,114,104.28]:[120,100,112.4,106,115.72];
  const types=direction==='bullish'?['L','H','L','H','L']:['H','L','H','L','H'];
  const points=prices.map((price,i)=>({price,type:types[i],index:10+i*10}));
  const previous={open:prices[4],high:prices[4]+1,low:prices[4]-1,close:prices[4]};
  const current=direction==='bullish'?{open:105,high:108,low:104.5,close:107}:{open:115,high:115.5,low:112,close:113};
  return {points,current,previous,atr:2,currentIndex:60};
}
test('recognizes a bullish Gartley only after a confirming closed candle',()=>{
 const f=fixture();const r=engine.evaluatePattern(f.points,'bullish',f);
 assert.equal(r.pattern,'Gartley');assert.equal(r.direction,'bullish');assert.ok(r.entry>r.stop);
 assert.ok(r.targets.target1>r.entry);assert.ok(r.targets.target2>r.targets.target1);
});
test('recognizes a bearish Gartley with mirrored ratios and levels',()=>{
 const f=fixture('bearish');const r=engine.evaluatePattern(f.points,'bearish',f);
 assert.equal(r.pattern,'Gartley');assert.equal(r.direction,'bearish');assert.ok(r.entry<r.stop);
 assert.ok(r.targets.target1<r.entry);assert.ok(r.targets.target2<r.targets.target1);
});
test('does not issue a harmonic setup without a reversal candle',()=>{
 const f=fixture();f.current={open:107,high:108,low:104,close:105};
 assert.equal(engine.evaluatePattern(f.points,'bullish',f),null);
});
test('rejects a pattern when the B retracement is outside the named pattern ratios',()=>{
 const f=fixture();f.points[2]={...f.points[2],price:103};
 assert.equal(engine.evaluatePattern(f.points,'bullish',f),null);
});
test('requires a candle after the D pivot and valid ATR',()=>{
 const f=fixture();f.currentIndex=f.points[4].index;
 assert.equal(engine.evaluatePattern(f.points,'bullish',f),null);
 const g=fixture();g.atr=0;assert.equal(engine.evaluatePattern(g.points,'bullish',g),null);
});
test('rejects malformed and non-chronological OHLC candles',()=>{
 const bars=Array.from({length:120},(_,i)=>({time:i+1,open:100,high:101,low:99,close:100}));
 bars[90]={...bars[90],high:1};
 assert.throws(()=>engine.analyze(bars),/Invalid or non-chronological/);
});
